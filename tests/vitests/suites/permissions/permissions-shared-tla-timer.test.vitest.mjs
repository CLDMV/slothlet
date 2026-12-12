/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-shared-tla-timer.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T07:12:52-08:00 (1796569972)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A timer an api file starts at its top level while it waits on a module with a top-level `await` another
 * api file started loading is that file's module's, on both runtimes (#762).
 *
 * @description
 * Fixture `api_test_shared_tla`:
 * ```
 * lib/shared.mjs   waits at its top level
 * api/first.mjs    starts loading shared.mjs with an import() it does not wait for
 * api/second.mjs   imports shared.mjs and waits; starts timers at its top level; each viaTimer*() reads the vault
 *                  from one of them
 * api/vault.mjs    get() → "SECRET"
 * ```
 * The rule the expected values come from: what an api file starts at its top level runs as that file's module
 * (docs/PERMISSIONS.md, "Code a file starts while it loads"). Node's own loader evaluates a file waiting on a module
 * with a top-level `await` in the flow that started the awaited module, so `second.mjs`'s top level runs in
 * `first.mjs`'s load; the timers are still `second`'s own. What the plain timer runs is held to `second` alone, and
 * what the async timer runs past its callback's first `await` is held to `first` as well on the async runtime, where
 * nothing on the stack says whose the continuation is — it refuses more than the live runtime's pin does, and never
 * allows more. Denying `first` changes nothing for what the plain timer runs, denying `second` refuses every read. The
 * plain timer also reads the vault in its own body, which runs as `second` on both runtimes. Under vitest's
 * module runner each file is evaluated in its importer's flow, so the rows run in Node processes of their own, all the
 * rows of one rule set in one process (see permissions-load-flow).
 *
 * @module tests/vitests/suites/permissions/permissions-shared-tla-timer
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_shared_tla/api");
const DENIED = "PERMISSION_DENIED";
const SECRET = "SECRET";

const MATRIX = [];
for (const attribution of ["precise", "fast"])
	for (const mode of ["eager", "lazy"])
		for (const runtime of ["async", "live"]) MATRIX.push({ name: `${attribution} ${mode}/${runtime}`, attribution, mode, runtime });

/** The routes: the vault read each timer runs, by the leaf that reads it out. */
const ROUTES = ["viaTimer", "viaTimerSync", "viaTimerFile", "viaTimerAsync", "viaTimerAsyncFn", "viaTimerMethod"];

/**
 * The rule sets, each with what every route gives under it, by the runtime: what the async timer runs past its
 * callback's first `await` is held to `first` as well on the async runtime, and to `second` alone on the live one,
 * whose pin answers the load that made the timer.
 * @param {string} runtime - The runtime the row builds its instance on.
 * @returns {Record<string, string>} What every route gives.
 */
const EXPECTED = (runtime) => ({
	nothing_denied: {
		viaTimer: SECRET,
		viaTimerSync: SECRET,
		viaTimerFile: SECRET,
		viaTimerAsync: SECRET,
		viaTimerAsyncFn: SECRET,
		viaTimerMethod: SECRET
	},
	first_denied: {
		viaTimer: SECRET,
		// The plain timer's own read is the file's top-level code in the synchronous sense, so it runs as `second` on
		// both runtimes; what the async timers read past their callbacks' first `await` is held to `first` as well on
		// the async runtime, and to `second` alone on the live one, whose pin answers the load that made the timer.
		viaTimerSync: SECRET,
		viaTimerFile: runtime === "async" ? DENIED : SECRET,
		viaTimerAsync: runtime === "async" ? DENIED : SECRET,
		viaTimerAsyncFn: runtime === "async" ? DENIED : SECRET,
		viaTimerMethod: runtime === "async" ? DENIED : SECRET
	},
	second_denied: {
		viaTimer: DENIED,
		viaTimerSync: DENIED,
		viaTimerFile: DENIED,
		viaTimerAsync: DENIED,
		viaTimerAsyncFn: DENIED,
		viaTimerMethod: DENIED
	}
});

/** The rule sets: the rules, keyed as {@link EXPECTED} keys them. */
const RULE_SETS = [
	{ key: "nothing_denied", rules: "nothing denied", list: [] },
	{ key: "first_denied", rules: "the module path first denied", list: [{ caller: "first", target: "vault.**", effect: "deny" }] },
	{ key: "second_denied", rules: "the module path second denied", list: [{ caller: "second", target: "vault.**", effect: "deny" }] }
];

/**
 * Build the fixture once per config and rule set, all rows in one Node process of their own, and read the vault from
 * the timers `second.mjs` started when it loaded.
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
					base: ${JSON.stringify(DIR)}, mode, runtime, silent: true,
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

describe("Permissions > a timer an api file starts while it waits on a shared top-level-await module", () => {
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
