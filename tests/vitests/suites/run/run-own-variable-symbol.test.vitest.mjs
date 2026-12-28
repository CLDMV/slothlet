/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-own-variable-symbol.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:13:36-08:00 (1798406016)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function under a symbol key that a deny rule refuses is refused in a run too, every way a caller
 * can reach it (#2287).
 * @description
 * A run saves the members its calls touched. A saved member under a symbol key goes through the same permission check
 * as one under a string key. The rows hold the refusal for a plain call, a call through the descriptor and a free call,
 * with the rule on the object's member and on the whole module, in all four configurations — and the allowed caller
 * is still served.
 *
 * Fixture: `api_tests/api_test_2287_own_variable_symbol` (`data.o` holds the symbol-keyed function, `data.set(n)`
 * changes it, `data.reader` reaches it three ways, `data.friend` is allowed).
 * @module tests/vitests/suites/run/run-own-variable-symbol
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { makeRig } from "../../setup/run-own-variable.mjs";

const BASE = path.resolve("api_tests/api_test_2287_own_variable_symbol/api");

/** Eager and lazy, async and live: the four configurations the refusal holds in. */
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The rule sits on the object's member, and on the whole module. */
const TARGETS = ["data.o.**", "data.**"];

/** The three ways the reader reaches the symbol-keyed function. */
const SHAPES = [
	["call", (v) => v.data.reader.call()],
	["free", (v) => v.data.reader.free()],
	["desc", (v) => v.data.reader.desc()]
];

/**
 * What a call answered: its value, or the code of the error it threw. A refusal throws at the call site, so the call
 * goes in as a thunk.
 * @param {Function} job - The call.
 * @returns {Promise<string>} The value, or the error's code.
 */
async function answered(job) {
	try {
		return String(await job());
	} catch (error) {
		return error?.code ?? String(error);
	}
}

describe.each(CONFIGS)("a refused function under a symbol key ($mode, $runtime)", (config) => {
	let rig;

	afterEach(async () => {
		if (rig) await rig.close();
	});

	it.each(TARGETS)(
		"a deny rule on %s refuses the reader's plain call, descriptor call and free call in the run, and serves the allowed friend",
		async (target) => {
			rig = await makeRig(
				BASE,
				{ ...config, permissions: "on" },
				{ permissions: { mode: "on", policy: "allow", rules: [{ caller: "data.reader.**", target, effect: "deny" }] } }
			);
			await rig.api.data.noop();
			const run = await rig.open();
			await run.do((v) => v.data.set(7));
			await rig.lane.out(() => rig.api.data.set(9));
			const inRun = {};
			for (const [name, call] of SHAPES) inRun[name] = await answered(() => run.do(call));
			expect(inRun).toEqual({ call: "PERMISSION_DENIED", free: "PERMISSION_DENIED", desc: "PERMISSION_DENIED" });
			expect(await answered(() => run.do((v) => v.data.friend.call()))).toBe("f7");
		}
	);

	it.each(TARGETS)("outside a run a deny rule on %s refuses the reader", async (target) => {
		rig = await makeRig(
			BASE,
			{ ...config, permissions: "on" },
			{ permissions: { mode: "on", policy: "allow", rules: [{ caller: "data.reader.**", target, effect: "deny" }] } }
		);
		await rig.api.data.noop();
		await rig.api.data.set(7);
		expect(await answered(() => rig.api.data.reader.call())).toBe("PERMISSION_DENIED");
	});
});
