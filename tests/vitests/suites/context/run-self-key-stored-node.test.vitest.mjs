/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-self-key-stored-node.test.vitest.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T04:24:01-08:00 (1797423841)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a run handed back from a module call and stored under a key of the run's own (`view.saved =
 * await api.twin.a`) reads back as the node: its members are callable and its writes stay in the run (#1580).
 *
 * Fixture: `api_tests/api_test_run_self_key_stored_node`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_self_key_stored_node/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_self_key_stored_node");
const BASE = path.join(FIXTURE, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a node a run stored under its own key reads back as the node — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		return api;
	}

	it("a member of the node reads through the stored key", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, async (v) => {
			v.saved = await api.twin.a;
			return v.saved.store;
		});
		expect(inRun).toBe(1);
	});

	it("a method of the node called through the stored key answers", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, async (v) => {
			v.saved = await api.twin.a;
			return [typeof v.saved.who, v.saved.who().store];
		});
		expect(inRun).toEqual(["function", 1]);
	});

	it("a write to a member of the node through the stored key stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, async (v) => {
			v.saved = await api.twin.a;
			v.saved.store = 5;
			return v.saved.store;
		});
		expect(inRun).toBe(5);
		// Once the run ends the instance is as it was.
		expect(await api.twin.raw()).toEqual(stateOf(makeValues()));
	});

	it("a member defined through the stored key stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, async (v) => {
			v.saved = await api.twin.a;
			v.saved.added = 7;
			return [v.saved.added, "added" in v.saved];
		});
		expect(inRun).toEqual([7, true]);
		expect(await api.twin.raw()).toEqual(stateOf(makeValues()));
	});

	it("a member removed through the stored key stays removed in the run alone", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, async (v) => {
			v.saved = await api.twin.a;
			delete v.saved.store;
			return [v.saved.store, "store" in v.saved];
		});
		expect(inRun).toEqual([undefined, false]);
		expect(await api.twin.raw()).toEqual(stateOf(makeValues()));
	});

	it("a plain value stored under the key stays the run's own", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, async (v) => {
			v.tag = "run";
			return v.tag;
		});
		expect(inRun).toBe("run");
	});
});
