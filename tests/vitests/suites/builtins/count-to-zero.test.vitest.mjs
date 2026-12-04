/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/count-to-zero.test.vitest.mjs
 *	@Date: 2026-11-30T21:21:10-08:00 (1796102470)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:39:02-08:00 (1796103542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The brand wrappers stay installed while any instance of any copy is alive, and every native is back
 * once none is.
 *
 * @description
 * Contract assumptions (no registry contract was published when this was written; names from design v4, B1/B5):
 * the registry is `globalThis[Symbol.for("cldmv.slothlet.builtins")]`; `status()` returns `{ installed, unavailable,
 * cycle }`; `cycle` changes only when the wrappers are installed again after an uninstall, so an unchanged `cycle`
 * across `reload()` and `restart()` means the count never reached 0 in between.
 *
 * Each row runs in a child process (`api_test_builtin_brand_copies/lib/count-to-zero.child.mjs`, `--expose-gc`) that
 * snapshots every own descriptor of the brand hosts before any copy loads; "the natives" are that snapshot. Copy B is
 * a second copy of this package in a scratch directory. In the child: two instances of copy A and one of copy B are
 * shut down in every order; one instance is reloaded and restarted; a load that fails, alone and while another copy's
 * instance is up; and an instance dropped without `shutdown()`, collected.
 * @module tests/vitests/suites/builtins/count-to-zero
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { makeCurrentCopy, runChildren, COPIES_FIXTURE } from "../../setup/slothlet-copies.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let copy;
const results = new Map();

beforeAll(async () => {
	copy = await makeCurrentCopy("brand-count");
	const outcomes = await runChildren(
		CONFIGS.map(({ mode, runtime }) => [
			"count-to-zero.child.mjs",
			{ copyB: copy.entry, fixtureA: COPIES_FIXTURE, fixtureB: copy.fixture, mode, runtime },
			{ gc: true }
		])
	);
	CONFIGS.forEach(({ mode, runtime }, i) => results.set(`${mode}/${runtime}`, outcomes[i]));
}, 600000);

afterAll(() => copy?.dispose());

/**
 * The child's result for a config, or a failure that shows its output.
 * @param {string} mode - Load mode.
 * @param {string} runtime - Runtime.
 * @returns {object} The result.
 */
function resultOf(mode, runtime) {
	const outcome = results.get(`${mode}/${runtime}`);
	if (!outcome?.result) throw new Error(`child produced no result (status ${outcome?.status}):\n${outcome?.stderr?.slice(-4000)}`);
	return outcome.result;
}

/**
 * Installed: the registry reports it and `Map.prototype.get` is not the snapshot's function.
 * @param {object} state - A recorded state.
 * @returns {void}
 */
function expectInstalled(state) {
	expect(state.hasRegistry).toBe(true);
	expect(state.installed).toBe(true);
	expect(state.mapGetNative).toBe(false);
}

/**
 * Uninstalled: the registry reports it and every brand host's descriptors equal the snapshot.
 * @param {object} state - A recorded state.
 * @returns {void}
 */
function expectNatives(state) {
	expect(state.installed).toBe(false);
	expect(state.mapGetNative).toBe(true);
	expect(state.changed).toEqual([]);
}

describe.each(CONFIGS)("brand wrappers count instances of every copy > $mode / $runtime", ({ mode, runtime }) => {
	it("leaves every brand host as it was until an instance loads", () => {
		const { before, afterImport } = resultOf(mode, runtime);
		expect(before.changed).toEqual([]);
		expect(afterImport.changed).toEqual([]);
		expect(afterImport.installed === true).toBe(false);
	});

	it.each(["a1,a2,b1", "a1,b1,a2", "a2,a1,b1", "a2,b1,a1", "b1,a1,a2", "b1,a2,a1"])(
		"keeps the wrappers until the last of two copy-A and one copy-B instance shuts down, in the order %s",
		(order) => {
			const steps = resultOf(mode, runtime).shutdownOrders[order];
			expect(steps).toHaveLength(4);
			for (const state of steps.slice(0, 3)) expectInstalled(state);
			expectNatives(steps[3]);
		}
	);

	it("keeps the same install cycle through reload and restart", () => {
		const { loaded, reloaded, restarted, shutDown } = resultOf(mode, runtime).lifecycle;
		expectInstalled(loaded);
		expectInstalled(reloaded);
		expectInstalled(restarted);
		expect(typeof loaded.cycle).toBe("number");
		expect(reloaded.cycle).toBe(loaded.cycle);
		expect(restarted.cycle).toBe(loaded.cycle);
		expectNatives(shutDown);
	});

	it("releases what a failed load took", () => {
		const { outcome, after, outcomeWhileUp, whileUp, end } = resultOf(mode, runtime).failed;
		expect(outcome.error).toBeTruthy();
		expectNatives(after);
		expect(outcomeWhileUp.error).toBeTruthy();
		expectInstalled(whileUp);
		expectNatives(end);
	});

	it("releases an instance dropped without shutdown once it is collected", () => {
		const { loaded, collected } = resultOf(mode, runtime).dropped;
		expectInstalled(loaded);
		expectNatives(collected);
	});
});
