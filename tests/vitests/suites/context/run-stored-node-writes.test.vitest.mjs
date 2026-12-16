/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-stored-node-writes.test.vitest.mjs
 *	@Date: 2026-12-15T00:00:00-08:00 (1797321600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T00:20:02-08:00 (1797409202)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write to a member of a node a run stored under a key of its own stays in the run (#1567). Inside
 * `run.self()`, a run that stores a node of the instance under a key of its own (`view.x = view.data.box`) and then
 * writes a member of it (`view.x.inner.n = 5`) used to change the instance's node; a write through the stored key stays
 * in the run the same as a write through `view.data.box` does, and so do a definition and a removal made through it,
 * the same writes made in a separate module call with the stored key handed over, and the same write made in a run
 * opened inside. Without the stored key the write stayed in the run already, as the control rows hold. The reference
 * is a node's view alone: a framework view (of a namespace object, a class's prototype, a function the root holds)
 * stored under the key keeps its writes in the run as itself, and the instance stays untouched (review round 1).
 *
 * Fixture: `api_tests/api_test_run_stored_node`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_stored_node/lib/values.mjs";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node");
const BASE = path.join(FIXTURE, "api");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a node a run stored under its own key is written as the run's — $mode / $runtime", ({ mode, runtime }) => {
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

	it("a write to a member of a node the run stored under its own key stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.x = v.data.box;
			v.x.inner.n = 5;
			// The run reads its write back through the stored key.
			return v.x.inner.n;
		});
		expect(inRun).toBe(5);
		// Once the run ends the instance is as it was.
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write to a member of the node through `data.box` stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.data.box.inner.n = 5;
			return v.data.box.inner.n;
		});
		expect(inRun).toBe(5);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a member defined through the stored key stays in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.x = v.data.box;
			v.x.inner.added = 7;
			return [v.x.inner.added, "added" in v.x.inner];
		});
		expect(inRun).toEqual([7, true]);
		const after = await api.data.raw();
		expect(after.box).toBe(JSON.stringify({ inner: { n: 1 } }));
	});

	it("a member removed through the stored key stays removed in the run alone", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.x = v.data.box;
			delete v.x.inner.n;
			return [v.x.inner.n, "n" in v.x.inner];
		});
		expect(inRun).toEqual([undefined, false]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("the same write made in a separate module call with the stored key handed over stays in the run", async () => {
		await load();
		const seen = await api.slothlet.context.run.self({}, async (v) => {
			v.x = v.data.box;
			const written = await api.writer.put(v.x);
			// The module reads its write back through the node as it was handed it.
			return [written, v.x.inner.n];
		});
		expect(seen).toEqual([5, 5]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("the same write made in a run opened inside stays in the run", async () => {
		await load();
		const seen = await api.slothlet.context.run.self({}, (v) => {
			v.x = v.data.box;
			return api.slothlet.context.run.self({}, () => {
				v.x.inner.n = 5;
				return v.x.inner.n;
			});
		});
		expect(seen).toBe(5);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a framework namespace member stored under the run's key keeps its writes in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.x = v.slothlet;
			v.x.probeFlag = 1;
			return v.x.probeFlag;
		});
		expect(inRun).toBe(1);
		// The namespace the view reads through is untouched: the write stayed in the run.
		expect("probeFlag" in api.slothlet).toBe(false);
	});

	it("a framework namespace member defined under the run's key keeps its writes in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			Object.defineProperty(v, "x", { value: v.slothlet, enumerable: true, configurable: true, writable: true });
			v.x.probeFlag = 1;
			return v.x.probeFlag;
		});
		expect(inRun).toBe(1);
		expect("probeFlag" in api.slothlet).toBe(false);
	});

	it("a class prototype stored under the run's key keeps its writes in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.px = v.klass.Klass.prototype;
			v.px.probeProto = 1;
			return v.px.probeProto;
		});
		expect(inRun).toBe(1);
		// The prototype the api holds is untouched: the write stayed in the run.
		expect("probeProto" in api.klass.Klass.prototype).toBe(false);
	});

	it("a framework root function stored under the run's key keeps its writes in the run", async () => {
		await load();
		const inRun = await api.slothlet.context.run.self({}, (v) => {
			v.sx = v.shutdown;
			v.sx.probeFn = 1;
			return v.sx.probeFn;
		});
		expect(inRun).toBe(1);
		// The function itself is untouched: the write stayed in the run.
		expect("probeFn" in api.slothlet.shutdown).toBe(false);
	});
});
