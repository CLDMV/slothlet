/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-prototype-own-tree.test.vitest.mjs
 *	@Date: 2026-11-30T20:26:53-08:00 (1796099213)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:32:33-08:00 (1796099553)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class's prototype in a run stays the run's, also once the run has a tree of its own (#1111), and an
 * array on it reads as an array (#1112).
 * @description
 * Writes a run makes to a class's prototype, or a plain function's, through `self` are the run's: they read back in the
 * run and are gone after it, whether or not the run mounted a module (which gives it a tree of its own). A write made
 * before the mount still reads in the run after it. An array held on the prototype is an array to `Array.isArray` in
 * the run, as it is outside.
 * @module tests/vitests/suites/context/run-prototype-own-tree
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = resolve("api_tests/api_test_run_prototype_tree");
const EXTRA = join(ROOT, "extra");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

/**
 * The host with the victim mounted as a module of its own.
 * @param {object} config - Mode and runtime.
 * @returns {Promise<object>} The api.
 */
async function mount(config) {
	const loaded = await slothlet({ base: join(ROOT, "host"), silent: true, ...config });
	await loaded.slothlet.api.add("victim", join(ROOT, "victim"), { id: "victim" });
	await loaded.victim;
	return loaded;
}

/**
 * What the instance's class and function read after the run: nothing the run wrote.
 * @param {object} loaded - The api.
 * @returns {object} What the instance reads.
 */
const instanceReads = (loaded) => {
	const A = loaded.victim.v.Account;
	return {
		kinds: A.prototype.kinds.length,
		frozen: Object.isFrozen(A.prototype),
		z: loaded.victim.v.echo.prototype.z,
		early: A.prototype.early
	};
};

const UNCHANGED = { kinds: 1, frozen: false, z: undefined, early: undefined };

describe.each(matrix)("a class prototype in a run ($mode, $runtime)", ({ mode, runtime }) => {
	it("writes in a run with no tree of its own stay in the run", async () => {
		api = await mount({ mode, runtime });
		expect(await api.probe.plainRun()).toEqual({ kinds: 2, frozen: true, z: 1, early: undefined });
		expect(instanceReads(api)).toEqual(UNCHANGED);
	});

	it("writes in a run that mounted a module stay in the run, and an earlier write still reads", async () => {
		api = await mount({ mode, runtime });
		expect(await api.probe.forkedRun(EXTRA)).toEqual({ kinds: 2, frozen: true, z: 1, early: "before the mount" });
		expect(instanceReads(api)).toEqual(UNCHANGED);
	});

	it("an array on the prototype is an array in the run, before and after the mount", async () => {
		api = await mount({ mode, runtime });
		expect(await api.probe.arrayInRun(EXTRA)).toEqual({ before: true, after: true });
	});
});
