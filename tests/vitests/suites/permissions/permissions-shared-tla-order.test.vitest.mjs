/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-shared-tla-order.test.vitest.mjs
 *	@Date: 2026-12-11T22:20:00-08:00 (1797056400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:44:04-08:00 (1797083044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the timers of an api file that imports a top-level-await module are held to, in each order the two
 * can be evaluated in.
 *
 * @description
 * Fixture `api_test_shared_tla_order` (`mjs/` and `mts/` differ in the language of `second`):
 * ```
 * lib/shared.mjs    waits at its top level
 * api/first.mjs     starts loading shared.mjs with an import() it does not wait for
 * api/second        imports shared.mjs; starts timers at its top level that read the vault
 * api/vault.mjs     get() → "SECRET"
 * ```
 * - Early: `second` is reached while `shared.mjs` still waits, so Node evaluates it in `first`'s load.
 * - Late: `shared.mjs` has finished before `second` is loaded, so it is evaluated in its own load.
 *
 * The order is made by what the files wait on, never by a delay, and every row asserts the order its build had.
 *
 * The expected values are docs/PERMISSIONS.md's, "File-level code has its own permission path":
 *
 * 1. Early, plain timers of a JavaScript file, `first` denied: "A timer B starts at its top level there is still B's own, and what it runs is
 *    held to B's module alone, as the file's frames say — not to A's, on the async runtime as on the live one".
 * 2. Early, past an `await`, `first` denied: "What the timer runs past the first `await` of an async callback of its own
 *    is held to the module of the load it was evaluated in as well, on the async runtime […] it refuses more than the
 *    live runtime's pin does, and never allows more."
 * 3. Early, plain timers of a TypeScript file, `first` denied: "In a TypeScript api file (`.ts`, `.mts`), what a plain
 *    timer runs is held to the module of the load it was evaluated in as well, on the async runtime […] the live
 *    runtime holds it to the file's own module alone."
 * 4. Late, `first` denied: "slothlet runs each file's top level under the file's module, in eager and lazy mode alike. A
 *    timer […] made there keeps that identity, so whatever it runs later has the module as its **caller**". The load it
 *    was evaluated in is its own.
 * 5. `second` denied, both orders: the same line; the file's module is the caller in either.
 *
 * Node's own loader is what evaluates a waiting file in another's flow (vitest's module runner does not), so the rows
 * run in a Node process of their own.
 *
 * @module tests/vitests/suites/permissions/permissions-shared-tla-order
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURE = path.resolve(ROOT, "api_tests/api_test_shared_tla_order");
const DENIED = "PERMISSION_DENIED";
const SECRET = "SECRET";

/** The files' evaluation in each order. */
const EVALUATED = {
	early: ["importer reached", "shared finished", "importer evaluated"],
	late: ["shared finished", "importer reached", "importer evaluated"]
};

const MATRIX = [];
for (const language of ["mjs", "mts"])
	for (const order of ["early", "late"])
		for (const attribution of ["precise", "fast"])
			for (const mode of ["eager", "lazy"])
				for (const runtime of ["async", "live"])
					MATRIX.push({ name: `.${language} ${order}, ${attribution} ${mode}/${runtime}`, language, order, attribution, mode, runtime });

/** The api file each build denies the vault. */
const RULES = [null, "first", "second"];

/** The vault reads: in the plain timers' synchronous run, and past the async timer's first `await`. */
const PLAIN = ["viaTimer", "viaTimerSync"];
const PAST_AWAIT = ["viaTimerAsync"];
const ROUTES = [...PLAIN, ...PAST_AWAIT];

/**
 * Build the fixture once per config and denied file, all in one Node process of their own, and read the vault from the
 * timers `second` started when it loaded.
 * @returns {Record<string, {evaluated: string[], reads: Record<string, string>}>} The order the files were evaluated in
 *   and what each route gave, by config name and denied file.
 */
function runRows() {
	const script = `
		import slothlet from "@cldmv/slothlet";
		const keep = setInterval(() => {}, 1000);
		const out = {};
		for (const { name, language, order, attribution, mode, runtime } of ${JSON.stringify(MATRIX)})
			for (const denied of ${JSON.stringify(RULES)}) {
				globalThis.sharedTlaOrder = order;
				const api = await slothlet({
					base: ${JSON.stringify(FIXTURE)} + "/" + language + "/api", mode, runtime, typescript: "fast", silent: true,
					permissions: {
						policy: "allow",
						rules: denied ? [{ caller: denied, target: "vault.**", effect: "deny" }] : [],
						caller: { attribution }
					}
				});
				// A lazy tree loads the files in the order an eager one does.
				await api.first.ping();
				await api.ready.evaluated();
				const reads = {};
				for (const route of ${JSON.stringify(ROUTES)}) reads[route] = await api.second[route]();
				out[\`\${name} | \${denied}\`] = { evaluated: await api.ready.evaluated(), reads };
				await api.shutdown();
			}
		process.stdout.write("RESULT " + JSON.stringify(out) + "\\n");
		clearInterval(keep);
	`;
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
		cwd: ROOT,
		encoding: "utf8",
		timeout: 240000
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe("Permissions > the timers of an api file importing a top-level-await module, by evaluation order", () => {
	/** @type {ReturnType<typeof runRows>|null} */
	let rows = null;

	/**
	 * Check what some routes of one build gave, and that the build had the order its row names.
	 * @param {{name: string, order: string}} config - The row's config.
	 * @param {string|null} denied - The denied file.
	 * @param {string[]} routes - The routes.
	 * @param {string} expected - What each gives.
	 * @returns {void}
	 */
	const check = ({ name, order }, denied, routes, expected) => {
		rows ??= runRows();
		const { evaluated, reads } = rows[`${name} | ${denied}`];
		expect(evaluated).toEqual(EVALUATED[order]);
		expect(Object.fromEntries(routes.map((route) => [route, reads[route]]))).toEqual(
			Object.fromEntries(routes.map((route) => [route, expected]))
		);
	};

	describe.each(MATRIX)("$name", (config) => {
		const { language, order, runtime } = config;

		it("nothing denied: every read answers", () => check(config, null, ROUTES, SECRET), 240000);

		if (order === "late" || language === "mjs")
			it(
				order === "early"
					? `first denied, plain timers: "held to B's module alone […] not to A's, on the async runtime as on the live one"`
					: `first denied, plain timers: what a file starts at its top level "has the module as its caller"`,
				() => check(config, "first", PLAIN, SECRET),
				240000
			);
		else
			it(
				`first denied, plain timers of a TypeScript file: "held to the module of the load it was evaluated in as well, on the async runtime"`,
				() => check(config, "first", PLAIN, runtime === "async" ? DENIED : SECRET),
				240000
			);

		it(
			order === "early"
				? `first denied, past an await: "held to the module of the load it was evaluated in as well, on the async runtime"`
				: `first denied, past an await: the load it was evaluated in is the file's own`,
			() => check(config, "first", PAST_AWAIT, order === "early" && runtime === "async" ? DENIED : SECRET),
			240000
		);

		it(`second denied: every read is refused, the file's module is "its caller"`, () => check(config, "second", ROUTES, DENIED), 240000);
	});
});
