/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-node-key-stored-view.test.vitest.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T00:00:00-08:00 (1797408000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node's view a run stored under a key of another node reads and writes as that node's own view does:
 * a write made below the stored key stays in the run, and once the run ends the instance is as it was (#1577). A view
 * of a node stored under the run's own key is the same reference (#1567), kept by the same shape there; this is the
 * leak one level down, where the stored key belongs to a node, and the write through it reached the instance
 * unrecorded. A plain value stored under a key of a node stays the run's own as before, and so does a write made
 * through the node directly.
 *
 * Fixture: `api_tests/api_test_run_node_key_stored_view`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_node_key_stored_view/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_node_key_stored_view");
const BASE = path.join(FIXTURE, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a node's view stored under a key of another node is a reference — $mode / $runtime", ({ mode, runtime }) => {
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

	it("a write to a member of the node through the stored key stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.data.holder = v.data.box;
			v.data.holder.inner.n = 5;
			// The run reads its write back through the stored key.
			return v.data.holder.inner.n;
		});
		expect(inRun).toBe(5);
		// Once the run ends the instance is as it was.
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a member defined through the stored key stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.data.holder = v.data.box;
			v.data.holder.inner.added = 7;
			return [v.data.holder.inner.added, "added" in v.data.holder.inner];
		});
		expect(inRun).toEqual([7, true]);
		const after = await api.data.raw();
		expect(after.box).toBe(JSON.stringify({ inner: { n: 1 } }));
	});

	it("a member removed through the stored key stays removed in the run alone", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.data.holder = v.data.box;
			delete v.data.holder.inner.n;
			return [v.data.holder.inner.n, "n" in v.data.holder.inner];
		});
		expect(inRun).toEqual([undefined, false]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("the same write made in a separate module call with the stored key handed over stays in the run", async () => {
		await load();
		const seen = await api.slothlet.context.run.self({}, async (v) => {
			v.data.holder = v.data.box;
			const written = await api.writer.put(v.data.holder);
			// The module reads its write back through the node as it was handed it.
			return [written, v.data.holder.inner.n];
		});
		expect(seen).toEqual([5, 5]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("the same write made in a run opened inside stays in the run", async () => {
		await load();
		const seen = await api.slothlet.context.run.self({}, (v) => {
			v.data.holder = v.data.box;
			return api.slothlet.context.run.self({}, () => {
				v.data.holder.inner.n = 5;
				return v.data.holder.inner.n;
			});
		});
		expect(seen).toBe(5);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write to a member of the node through the node itself stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.data.box.inner.n = 5;
			return v.data.box.inner.n;
		});
		expect(inRun).toBe(5);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a plain value stored under a key of a node stays the run's own", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.data.tag = "run";
			return v.data.tag;
		});
		expect(inRun).toBe("run");
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});
});
