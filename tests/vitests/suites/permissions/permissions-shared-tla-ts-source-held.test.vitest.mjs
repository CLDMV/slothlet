/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-shared-tla-ts-source-held.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T06:36:11-08:00 (1796567771)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A timer of an api file whose source cannot be read for its frames is held to the load's module beside
 * its own, on the async runtime (#762).
 *
 * @description
 * Fixture `api_test_shared_tla_ts`: the TypeScript form of `api_test_shared_tla` — `first.mjs` starts loading
 * `lib/shared.mjs` with an import() it does not wait for, and `second.mts` waits on it and starts timers at its top
 * level. A TypeScript api file's code runs from the compiled copy the loader writes, so the file its frames name is
 * none of its leaves': the source of those frames cannot be read, and the walk cannot tell an async function's
 * continuation there. The rule holds what the timers run to the load's module beside the file's own rather than
 * dropping the load's module (docs/PERMISSIONS.md, "Code a file starts while it loads"): denying `first` refuses every
 * read of the vault the file's timers make, on the async runtime, where the live runtime's pin answers the load that
 * made the timer and holds `second` alone. Node's own loader evaluates a file waiting on a module with a top-level
 * `await` in the flow that started the awaited module, and vitest's module runner evaluates each file in its
 * importer's, so the rows run in Node processes of their own (see permissions-load-flow).
 *
 * @module tests/vitests/suites/permissions/permissions-shared-tla-ts-source-held
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_shared_tla_ts/api");
const DENIED = "PERMISSION_DENIED";
const SECRET = "SECRET";

const MATRIX = [];
for (const attribution of ["precise", "fast"])
	for (const mode of ["eager", "lazy"])
		for (const runtime of ["async", "live"]) MATRIX.push({ name: `${attribution} ${mode}/${runtime}`, attribution, mode, runtime });

/** The routes: the vault read each timer runs, by the leaf that reads it out. */
const ROUTES = ["viaTimer", "viaTimerSync"];

/**
 * The rule sets, each with what every route gives under it, by the runtime: the reads are held to `first` beside
 * `second` on the async runtime, and to `second` alone on the live one, whose pin answers the load that made the
 * timer.
 * @param {string} runtime - The runtime the row builds its instance on.
 * @returns {Record<string, string>} What every route gives.
 */
const EXPECTED = (runtime) => ({
	nothing_denied: { viaTimer: SECRET, viaTimerSync: SECRET },
	first_denied: {
		viaTimer: runtime === "async" ? DENIED : SECRET,
		viaTimerSync: runtime === "async" ? DENIED : SECRET
	},
	second_denied: { viaTimer: DENIED, viaTimerSync: DENIED }
});

/** The rule sets: the rules, keyed as {@link EXPECTED} keys them. */
const RULE_SETS = [
	{ key: "nothing_denied", rules: "nothing denied", list: [] },
	{ key: "first_denied", rules: "the module path first denied", list: [{ caller: "first", target: "vault.**", effect: "deny" }] },
	{ key: "second_denied", rules: "the module path second denied", list: [{ caller: "second", target: "vault.**", effect: "deny" }] }
];

/**
 * Build the fixture once per config and rule set, all rows in one Node process of their own, and read the vault from
 * the timers `second.mts` started when it loaded.
 * @returns {Record<string, string>} What each route gave, by config name and rule set.
 */
function runRows() {
	const script = `
		import slothlet from "@cldmv/slothlet";
		const keep = setInterval(() => {}, 1000);
		const out = {};
		for (const { name, attribution, mode, runtime } of ${JSON.stringify(MATRIX)})
			for (const { key, rules, list } of ${JSON.stringify(RULE_SETS)}) {
				const api = await slothlet({
					base: ${JSON.stringify(DIR)}, mode, runtime, typescript: "fast", silent: true,
					permissions: { policy: "allow", rules: list, caller: { attribution } }
				});
				// A lazy tree loads the files in the order an eager one does: first before second.
				await api.first.ping();
				const reads = {};
				for (const route of ${JSON.stringify(ROUTES)}) reads[route] = api.second[route]();
				await api.vault.get();
				for (const route of ${JSON.stringify(ROUTES)}) out[\`\${name} | \${key} | \${route}\`] = await reads[route];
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

describe("Permissions > a timer of an api file whose source cannot be read for its frames", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runRows());

	describe.each(MATRIX)("$name", ({ name, runtime }) => {
		it.each(RULE_SETS)(
			"the timers the file started when it loaded run as the rule set says, $rules",
			({ key }) => {
				const expected = EXPECTED(runtime)[key];
				for (const route of ROUTES) expect(answers()[`${name} | ${key} | ${route}`]).toBe(expected[route]);
			},
			240000
		);
	});
});
