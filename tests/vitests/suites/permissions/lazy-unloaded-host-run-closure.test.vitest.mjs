/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/lazy-unloaded-host-run-closure.test.vitest.mjs
 *	@Date: 2026-12-09T07:21:20-08:00 (1796829680)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:54:55-08:00 (1796831695)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference the host read while its node was not loaded, used by a closure a module left for the host to run.
 *
 * @description
 * The host reads `api.vault.get` (call shape) or `api.vault` (read shape) while `vault` has not loaded, hands the reference
 * to `alpha`, and `alpha` leaves `() => ref()` / `() => ref.setting` on a global. Nothing is handed back through the api.
 * The host then runs the closure itself. Code of `alpha` is running, so the use is decided as `alpha`, in both composition
 * modes and on both runtimes, whether or not the node had loaded when the reference was read.
 *
 * @module tests/vitests/suites/permissions/lazy-unloaded-host-run-closure
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_unloaded_host_run_closure/api");
const KEY = "__unloadedHostRunClosure";
const DENIED = "PERMISSION_DENIED";

/**
 * Run the shape once.
 * @param {"eager"|"lazy"} mode - Composition mode.
 * @param {"live"|"async"} runtime - Runtime.
 * @param {"call"|"read"} shape - `ref()` on `api.vault.get`, or `ref.setting` on `api.vault`.
 * @param {object[]} rules - Permission rules.
 * @returns {Promise<string>} The value, or the error code.
 */
async function probe(mode, runtime, shape, rules) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { policy: "allow", rules } });
	try {
		await api.alpha.give(() => 1); // loads alpha; vault stays unloaded
		globalThis[KEY] = undefined;
		if (shape === "call") await api.alpha.give(api.vault.get);
		else await api.alpha.read(api.vault);
		const fn = globalThis[KEY];
		try {
			return String(await fn());
		} catch (error) {
			return error?.code ?? String(error);
		}
	} finally {
		globalThis[KEY] = undefined;
		await api.shutdown();
	}
}

const RULES = {
	none: [],
	"deny alpha": [{ caller: "alpha.**", target: "vault.**", effect: "deny" }]
};

// [runtime, shape, rule set, answer in both modes]
const ROWS = [
	["live", "call", "none", "SECRET"],
	["live", "call", "deny alpha", DENIED],
	["live", "read", "none", "VAL"],
	["live", "read", "deny alpha", DENIED],
	["async", "call", "none", "SECRET"],
	["async", "call", "deny alpha", DENIED],
	["async", "read", "none", "VAL"],
	["async", "read", "deny alpha", DENIED]
];

describe("a reference read by the host while its node is unloaded, used by a closure a module left for the host to run", () => {
	for (const [runtime, shape, ruleSet, answer] of ROWS) {
		describe(`${runtime} / ${shape} / ${ruleSet}`, () => {
			it.each(["eager", "lazy"])(`${answer} in %s mode`, async (mode) => {
				expect(await probe(mode, runtime, shape, RULES[ruleSet])).toBe(answer);
			});
		});
	}
});
