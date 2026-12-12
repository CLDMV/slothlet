/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/realms.test.vitest.mjs
 *	@Date: 2026-11-30T21:21:10-08:00 (1796102470)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:39:03-08:00 (1796103543)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Each realm has its own brand state: a worker thread's instance installs and counts in the worker
 * only, and a node handed into a `vm` context fails that context's brand checks (design v4, B9 and D6).
 *
 * @description
 * Contract assumptions (no registry contract was published when this was written; names from design v4, B1):
 * the registry is `globalThis[Symbol.for("cldmv.slothlet.builtins")]` and `status()` returns `{ installed, … }`.
 *
 * Each row runs in a child process (`api_test_builtin_brand_copies/lib/realms.child.mjs`) with a worker
 * (`realms.worker.mjs`). The worker loads first and reports its state; the main thread, which has not loaded slothlet
 * yet, reports its own; then the main thread loads, the worker shuts down, and both report again. The natives are a
 * snapshot taken in each thread before slothlet loads there; expected reads come from the owner's file imported as a
 * plain module.
 * @module tests/vitests/suites/builtins/realms
 */

import { describe, it, expect, beforeAll } from "vitest";
import { runChildren, COPIES_FIXTURE } from "../../setup/slothlet-copies.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

const results = new Map();

beforeAll(async () => {
	const outcomes = await runChildren(
		CONFIGS.map(({ mode, runtime }) => ["realms.child.mjs", { fixtureA: COPIES_FIXTURE, mode, runtime }]),
		4
	);
	CONFIGS.forEach((config, i) => results.set(config.name, outcomes[i]));
}, 300000);

/**
 * The child's result for a config, or a failure that shows its output.
 * @param {string} name - The config's name.
 * @returns {object} The result.
 */
function resultOf(name) {
	const outcome = results.get(name);
	if (!outcome?.result) throw new Error(`child produced no result (status ${outcome?.status}):\n${outcome?.stderr?.slice(-4000)}`);
	return outcome.result;
}

describe.each(CONFIGS)("brand state per realm > $name", ({ name }) => {
	it("installs in a worker without touching the main thread", () => {
		const { workerLoaded, mainWhileWorkerUp, plain } = resultOf(name);
		expect(workerLoaded.phase).toBe("loaded");
		expect(workerLoaded.state.installed).toBe(true);
		expect(workerLoaded.state.mapGetNative).toBe(false);
		expect(workerLoaded.get).toEqual({ value: plain.get });
		expect(mainWhileWorkerUp.hasRegistry).toBe(false);
		expect(mainWhileWorkerUp.changed).toEqual([]);
	});

	it("counts the worker's instances apart from the main thread's", () => {
		const { mainLoaded, workerDown, mainAfterWorker, mainEnd } = resultOf(name);
		expect(mainLoaded.installed).toBe(true);
		expect(workerDown.phase).toBe("down");
		expect(workerDown.state.installed).toBe(false);
		expect(workerDown.state.changed).toEqual([]);
		expect(mainAfterWorker.installed).toBe(true);
		expect(mainAfterWorker.mapGetNative).toBe(false);
		expect(mainEnd.installed).toBe(false);
		expect(mainEnd.changed).toEqual([]);
	});

	it("answers a brand call on a node in the realm it was made in", () => {
		const { hostGet, plain } = resultOf(name);
		expect(hostGet).toEqual({ value: plain.get });
	});

	it("leaves another realm's brand check refusing a node", () => {
		const { inContext, plain } = resultOf(name);
		// A node that is one of slothlet's views fails the other realm's check (D6); where the host holds the object
		// itself, the other realm answers as plain JavaScript does for any object of this realm.
		expect(inContext.node).toEqual(inContext.isProxy ? { error: "TypeError" } : { value: plain.get });
	});
});
