/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-tla-provenance.test.vitest.mjs
 *	@Date: 2026-12-21T22:24:17-08:00 (1797920657)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T22:24:17-08:00 (1797920657)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What an api file starts at its top level while it waits on a module with a top-level `await` another api
 * file started loading runs as that file's module with `caller.provenance` off, as it does with it on (#2043).
 *
 * @description
 * Fixture `api_test_2043_tla`:
 * ```
 * lib/shared.mjs   waits at its top level
 * api/alpha.mjs    starts loading shared.mjs with an import() it does not wait for
 * api/beta.mjs     imports shared.mjs and waits; reads the vault at its top level, then starts a timer, a promise
 *                  continuation and an async function there, each of which reads the vault once
 * api/vault.mjs    get() → "SECRET"
 * ```
 * The rule the expected values come from: what an api file starts at its top level runs as that file's module, under
 * every setting of `caller.provenance` (docs/PERMISSIONS.md, "Code a file starts while it loads"). Node's own loader
 * evaluates a file waiting on a module with a top-level `await` in the flow that started the awaited module, so
 * `beta.mjs`'s top level runs in `alpha.mjs`'s load; the file's own code is still its own. The read at the file's own
 * top level is refused with `CONTEXT_NOT_ACTIVE_SELF` in every config, whatever `caller.provenance` says: the file is
 * still loading while its top level runs, and code of a file still loading has no `self` (docs/PERMISSIONS.md, "Code
 * that enters another flow by itself"); so are the read the promise continuation runs and the read the async function
 * runs past its first `await`, whose continuations pick up with no module to run as, in every config alike. The timer's
 * queued job and the async timer's own read past its first `await` are the reads the rows tell apart: as `beta`'s own,
 * a deny on `beta` refuses them and a deny on `alpha` does not; the async timer's own code past its first `await` is
 * the continuation the engine began, held to `alpha` as well on the async runtime, where nothing on the stack says whose
 * it is, and to `beta` alone on the live one, whose pin answers the load that made them. With `caller.provenance: false`
 * the frames are not read for code a call was handed, but a file's own top-level flow is placed the same way either
 * way, so every row gives what the `provenance: true` rows give. Under vitest's module runner each file is evaluated in
 * its importer's flow, so the rows run in Node processes of their own, all the rows of one rule set in one process
 * (see permissions-load-flow).
 *
 * @module tests/vitests/suites/permissions/permissions-tla-provenance
 */
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const DIR = path.resolve(ROOT, "api_tests/api_test_2043_tla/api");
const DENIED = "PERMISSION_DENIED";
const SECRET = "SECRET";
const REFUSED = "CONTEXT_NOT_ACTIVE_SELF";

const MATRIX = [];
for (const attribution of ["precise", "fast"])
	for (const provenance of [true, false])
		for (const mode of ["eager", "lazy"])
			for (const runtime of ["async", "live"])
				MATRIX.push({ name: `${attribution} provenance ${provenance} ${mode}/${runtime}`, attribution, provenance, mode, runtime });

/** The routes: the vault read each job runs, by the leaf that reads it out. */
const ROUTES = ["viaTopLevel", "viaTimer", "viaPromise", "viaTimerFile", "viaAsyncFn"];

/**
 * The rule sets, each with what every route gives under it, by the runtime: the top-level read and the reads the
 * continuation and the async function run are refused in every config alike, and the async timer's own read past its
 * first `await` is held to `alpha` as well on the async runtime, and to `beta` alone on the live one, whose pin answers
 * the load that made it.
 * @param {string} runtime - The runtime the row builds its instance on.
 * @returns {Record<string, Record<string, string>>} What every route gives, by the rule set.
 */
const EXPECTED = (runtime) => ({
	beta_denied: {
		viaTopLevel: REFUSED,
		viaTimer: DENIED,
		viaPromise: REFUSED,
		viaTimerFile: DENIED,
		viaAsyncFn: REFUSED
	},
	alpha_denied: {
		viaTopLevel: REFUSED,
		viaTimer: SECRET,
		viaPromise: REFUSED,
		viaTimerFile: runtime === "async" ? DENIED : SECRET,
		viaAsyncFn: REFUSED
	}
});

/** The rule sets: the rules, keyed as {@link EXPECTED} keys them. */
const RULE_SETS = [
	{
		key: "beta_denied",
		rules: "the module path beta denied",
		list: [
			{ caller: "beta", target: "vault.**", effect: "deny" },
			{ caller: "beta.**", target: "vault.**", effect: "deny" }
		]
	},
	{
		key: "alpha_denied",
		rules: "the module path alpha denied",
		list: [
			{ caller: "alpha", target: "vault.**", effect: "deny" },
			{ caller: "alpha.**", target: "vault.**", effect: "deny" }
		]
	}
];

/**
 * Build the fixture once per config and rule set, all rows in one Node process of their own, and read the vault from
 * the top level, the timer, the continuation and the async function `beta.mjs` started when it loaded.
 * @returns {Record<string, string>} What each route gave, by config name and rule set.
 */
function runRows() {
	const script = `
		import slothlet from "@cldmv/slothlet";
		const keep = setInterval(() => {}, 1000);
		const out = {};
		for (const { name, attribution, provenance, mode, runtime } of ${JSON.stringify(MATRIX)})
			for (const { key, rules, list } of ${JSON.stringify(RULE_SETS)}) {
				const api = await slothlet({
					base: ${JSON.stringify(DIR)}, mode, runtime, silent: true,
					permissions: { policy: "allow", rules: list, caller: { attribution, provenance } }
				});
				// A lazy tree loads the files in the order an eager one does: alpha before beta.
				await api.alpha.ping();
				const reads = {};
				for (const route of ${JSON.stringify(ROUTES)}) reads[route] = api.beta[route]();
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

describe("Permissions > what an api file starts at its top level with caller.provenance off", () => {
	/** @type {Record<string, string>|null} */
	let rows = null;
	const answers = () => (rows ??= runRows());

	describe.each(MATRIX)("$name", ({ name, runtime }) => {
		it.each(RULE_SETS)("the reads at the file's top level run as the rule set says, $rules", ({ key }) => {
			const expected = EXPECTED(runtime)[key];
			for (const route of ROUTES) expect(answers()[`${name} | ${key} | ${route}`]).toBe(expected[route]);
		});
	});
});
