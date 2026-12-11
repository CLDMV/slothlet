/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-captured-node-writes.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T20:14:09-08:00 (1796962449)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node a module captured before a run reads and writes as the run does inside it, whichever path
 * reached the access: a write the module makes through the captured node in a run stays in the run, the run's own
 * view reads it, and once the run ends the instance is as it was (#1271). A read through the captured node answers
 * the instance as of the run's start, so a write the instance makes after the run started does not reach it, as a
 * read through `self` there does not. The same holds for a write the host's getter on the api root reaches a module
 * call with, read inside a run.
 *
 * Fixture: `api_tests/api_test_run_captured_node`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_captured_node/lib/values.mjs";

const FIXTURE = path.resolve(TEST_DIRS.API_TEST_RUN_CAPTURED_NODE);
const BASE = path.join(FIXTURE, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a node captured before a run reads and writes as the run does — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture and capture the `data` node, before any run.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		expect(await api.calls.capture()).toBe(true);
		return api;
	}

	it("a write the module makes through the captured node in a run stays in the run", async () => {
		await load();
		const seen = await api.slothlet.context.run({}, async () => {
			const made = api.calls.writeRoot();
			// The run's own view reads it, as one made through `self` there.
			const inRun = await api.writer.selfReadRg();
			return [made, inRun];
		});
		// The module reads its write back through the same node, as plain JS reads it, and the run's view reads it too.
		expect(seen).toEqual(["written", "written"]);
		// Once the run ends the instance is as it was.
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write the host's root getter reaches the module with in a run stays in the run", async () => {
		await load();
		Object.defineProperty(api, "rg", { get: () => api.calls.writeRoot(), configurable: true });
		const seen = await api.slothlet.context.run({}, async () => [api.rg, await api.writer.selfReadRg()]);
		expect(seen).toEqual(["written", "written"]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a read through the captured node in a run answers the instance as of the run's start", async () => {
		await load();
		const seen = await api.slothlet.context.run({}, async () => {
			api.data.obj2.a = 99; // the host's change through api reaches the instance
			return [await api.calls.heldReadA(), await api.writer.selfReadA()];
		});
		// Both answers are the run's: the write the instance made after the run started does not reach it.
		expect(seen).toEqual([1, 1]);
		expect(api.data.obj2.a).toBe(99);
	});
});
