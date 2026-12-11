/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-tree-accessor-carried.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T21:07:06-08:00 (1796965626)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's tree holds an accessor a node held as the run started: a getter a module's node holds
 * (one returning a node it keeps) answers through the copy's own accessor, so a read of the node it returns is
 * the node, in the run that got the tree and in the ones opened in it (#1273). Before the fix the copy's walk
 * took the accessor for a member the node did not hold then (the run-start version leaves accessors to be read
 * live) and removed it, so the getter answered `undefined` once the copy was built — three runs deep the node
 * a getter returns read `undefined` where eager read the node.
 *
 * Fixture: `api_tests/api_test_936_borrow` (`data.lent.node` is the getter; `extra` is mounted in the runs, as
 * `run-borrow-routing` does).
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests", "api_test_936_borrow");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a run's tree holds an accessor a node held as the run started — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
	});

	/**
	 * Load the fixture and capture, as `run-borrow-routing` sets a scenario up.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await api.calls.capture();
		return api;
	}

	it("a node a getter returns reads as the node, three runs deep, once the innermost run has a tree of its own", async () => {
		await load();
		const nested = (fn) => api.slothlet.context.run.self({}, fn);
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			const deep = await nested(async () =>
				nested(async (inner3) => {
					await api.slothlet.api.add("extra3", EXTRA);
					inner3.data.lent.node.z = 19;
					// The write reads back through the node the getter returned, as plain JS reads it.
					return inner3.data.lent.node.z;
				})
			);
			// The nested run's write stays in it: the run outside reads the node as it was, and the instance
			// holds nothing of it.
			const outer = view.data.lent.node.z ?? null;
			const instance = api.data.obj2.z ?? null;
			return [deep, outer, instance];
		});
		expect(seen).toEqual([19, null, null]);
	});

	it("a read of the node a getter returns through the run's tree answers the node, not nothing", async () => {
		await load();
		const seen = await api.slothlet.context.run.self({}, async (view) => {
			const deep = await api.slothlet.context.run.self({}, async () =>
				api.slothlet.context.run.self({}, async (inner3) => {
					await api.slothlet.api.add("extra3", EXTRA);
					const node = inner3.data.lent.node;
					return node === undefined || node === null ? "missing" : typeof node;
				})
			);
			const outer = view.data.lent.node;
			return [deep, outer === undefined || outer === null ? "missing" : typeof outer];
		});
		expect(seen).toEqual(["object", "object"]);
	});
});
