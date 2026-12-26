/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-removed-node-await-after-remove.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T11:39:08-08:00 (1797881948)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node held before `remove()` of its folder, awaited after it (#1539).
 *
 * @description
 * A reference held before `api.slothlet.api.remove("d1")`, awaited after the removal, settles with the emptied
 * removed node, as eager answers — whether the node was loaded or still to load when it was held and removed. A
 * lazy node whose folder was removed is unmaterialized and can never load again, so its `then` must not wait on a
 * load that answers at once and resolves with the node itself, thenable again: that await never settles. A
 * never-settling await here spins microtasks and starves the worker, so no in-row timer can fire — the runner's
 * per-file watchdog fails the file instead, which is how the rows ran red before the fix. The rows' own timeout
 * bounds a settled-but-slow answer, and no timer races the await. A node re-added under the same path after the
 * removal is a fresh node: it loads and answers, and the held reference stays the removed one.
 * @module tests/vitests/suites/lazy/lazy-removed-node-await-after-remove
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_run_removed_folder/api");
const D1 = resolve("api_tests/api_test_run_removed_folder/api/d1");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** A bound the row itself controls: a settled-but-slow await fails the row at it, and no timer races the await. */
const ROW_TIMEOUT = 30_000;

/** Whether the node was loaded before the removal, and how the row names it. */
const LOADS = [
	["still to load", false],
	["loaded", true]
];

/**
 * The configurations the rows run under, on top of the mode and runtime. `readd` re-adds the folder after the
 * removal; the rest are the permission system off, on, and on with a deny in effect.
 * @type {Array<{name: string, options: object}>}
 */
const SCENARIOS = [
	{ name: "permissions off", options: {} },
	{ name: "permissions on", options: { permissions: { policy: "allow" } } },
	{
		name: "permissions on with a deny",
		options: { permissions: { policy: "deny", rules: [{ caller: "**", target: "d1.**", effect: "allow" }] } }
	},
	{ name: "a re-add after the removal", options: { readd: true } }
];

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * Build the instance, hold the node, optionally load it, and remove its folder.
 * @param {object} options - Instance options (`mode`, `runtime`, permissions).
 * @param {boolean} load - Whether the node is loaded before the removal.
 * @returns {Promise<*>} The held reference.
 */
async function holdAcrossRemoval(options, load) {
	api = await slothlet({ base: API, silent: true, ...options });
	const held = api.d1;
	if (load) await api.d1.d2.leaf.f();
	expect(await api.slothlet.api.remove("d1")).toBe(true);
	return held;
}

/**
 * The answers eager gives a reference awaited after the removal of its folder: the same object the hold kept,
 * listing no members.
 * @param {*} held - The held reference.
 * @returns {Promise<void>} Throws when the await does not settle, or the settled value differs.
 */
async function expectRemovedNodeAnswer(held) {
	const settled = await held;
	expect(settled).toBe(held);
	expect(Reflect.ownKeys(settled)).toEqual([]);
	// The member the folder held is gone from every surface: `in` denies it and no descriptor describes it.
	expect(Reflect.has(settled, "d2")).toBe(false);
	expect(Object.getOwnPropertyDescriptor(settled, "d2")).toBeUndefined();
}

describe.each(matrix)("a node held before remove() of its folder, awaited after it ($mode, $runtime)", ({ mode, runtime }) => {
	for (const scenario of SCENARIOS) {
		for (const [holdName, load] of LOADS) {
			it(
				`a reference the node held ${holdName} settles with the emptied removed node (${scenario.name})`,
				{ timeout: ROW_TIMEOUT },
				async () => {
					const { readd, ...instanceOptions } = scenario.options;
					const held = await holdAcrossRemoval({ mode, runtime, ...instanceOptions }, load);
					if (readd) {
						await api.slothlet.api.add("d1", D1, { id: "d1" });
						// The node under the path now is the re-added one: it loads and answers as its folder does.
						expect(await api.d1.d2.leaf.f()).toBe("leaf");
					}
					// The held reference is the node the removal emptied, not the re-added one.
					await expectRemovedNodeAnswer(held);
				}
			);
		}
	}
});
