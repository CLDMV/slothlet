/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-builtin-node-before-tree.test.vitest.mjs
 *	@Date: 2026-12-03T00:00:00-08:00 (1796284800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T02:31:14-08:00 (1798021874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A built-in node the host reads before a run has a tree of its own follows the run's tree once it has
 * one (#1142).
 * @description
 * Inside a run, a node for a built-in data object (`api.data.map`) read before the run gets a tree of its own answers as
 * the object at its path in the run's tree, the same way a plain object node does: the run's own writes show through it,
 * and a write through it reaches the run's tree (and the instance, as the host's writes through `api` do). Before the
 * run has a tree it answers the instance's object, as it does outside runs, and what the host writes through it is
 * there after the run.
 *
 * The run gets its tree with an `api.slothlet.api.add()` of a small folder, and module code makes the run's own write
 * through `self` (`api.writer.write`), which stays in the run under full isolation. Eager and lazy, async and live.
 *
 * Fixture: `api_tests/api_test_run_host_builtin_writes` (`data.map` is the node read early, and `writer` makes the
 * run's own write).
 * @module tests/vitests/suites/run/run-host-builtin-node-before-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_host_builtin_writes/api");
const EXTRA = path.resolve("api_tests/api_test_run_host_builtin_writes/extra");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)("a built-in node read before a run has a tree of its own ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture, with its files loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation: "full" } });
		opened.push(api);
		await api.data.state();
		await api.writer.read("mapSet");
		return api;
	}

	it("follows the run's tree once the run has one, and its writes reach it", async () => {
		const api = await load();
		let early;
		await api.slothlet.context.run({}, async () => {
			early = api.data.map;
			await api.slothlet.api.add("extra", EXTRA);
			// The run's own write (module code through `self`, kept in the run) shows through the early node.
			const written = await api.writer.write("mapSet", "member");
			expect(written.result.value).toBe(true);
			expect(early.get("k")).toBe(2);
			// A write through the early node reaches the run's tree, as a write through the object at its path does.
			expect(early.set("e", 1)).toBe(early);
			expect(api.data.map.has("e")).toBe(true);
		});
		await new Promise((resolve) => setTimeout(resolve, 30));
		// The host's write is on the instance after the run, as its writes through `api` are; the module's is not.
		expect(api.data.map.has("e")).toBe(true);
		expect(api.data.map.has("k")).toBe(false);
	});

	it("answers the instance's object while the run has no tree of its own, and its writes are kept", async () => {
		const api = await load();
		let early;
		await api.slothlet.context.run({}, () => {
			early = api.data.map;
			expect(early.set("e", 1)).toBe(early);
			expect(api.data.map.has("e")).toBe(true);
		});
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(api.data.map.has("e")).toBe(true);
	});
});
