/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-captured-node-writes.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:28:12-08:00 (1797042492)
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
 * call with, read inside a run. A run opened in another is a run like any: the write the module makes through the
 * captured node there stays in that run, whether either run has a tree of its own, and the run outside it does not
 * read it, as two plain-JS copies of the world would hold it. In lazy mode a member of the node captured before the
 * node loaded (its stand-in) does the same.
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
const EXTRA = path.join(FIXTURE, "extra");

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

	/**
	 * Open a run nested `depth` runs deep, the outer one with a tree of its own when `outerTree` is set, and in the
	 * innermost run write through the captured node and read it back through the run's `self`.
	 * @param {number} depth - How many runs deep the write is made (2 or more).
	 * @param {boolean} outerTree - Whether the outermost run mounts a module first, to get a tree of its own.
	 * @returns {Promise<Array<*>>} What each run read, innermost first, outermost last.
	 */
	function nestedWrite(depth, outerTree) {
		// `?? null`: a lazy leaf's first call hands back undefined for null under vitest (#1334); drop it once that is fixed.
		const open = async (level) => {
			if (level === depth) return [[await api.calls.writeRoot(), (await api.writer.selfReadRg()) ?? null]];
			const inner = await api.slothlet.context.run({}, () => open(level + 1));
			return [...inner, (await api.writer.selfReadRg()) ?? null];
		};
		return api.slothlet.context.run({}, async () => {
			if (outerTree) await api.slothlet.api.add("extra1271", EXTRA);
			const inner = await api.slothlet.context.run({}, () => open(2));
			return [...inner, (await api.writer.selfReadRg()) ?? null];
		});
	}

	it("a write the module makes through the captured node in a run opened in another stays in that run", async () => {
		await load();
		// The nested run reads its write, as one made through `self` there; the run outside it reads nothing of it.
		expect(await nestedWrite(2, false)).toEqual([["written", "written"], null]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write through the captured node in a run opened in one with a tree of its own stays in the nested run", async () => {
		await load();
		expect(await nestedWrite(2, true)).toEqual([["written", "written"], null]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write through the captured node three runs deep stays in the innermost run", async () => {
		await load();
		expect(await nestedWrite(3, false)).toEqual([["written", "written"], null, null]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write through a member captured before its node loaded stays in the run", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		// Captured first: in lazy mode nothing has read `data` yet, so the module holds the stand-in for `data.obj2`.
		expect(await api.calls.captureMember()).toBe(true);
		// `?? null`: see #1334 (a lazy leaf's first call hands back undefined for null under vitest).
		const seen = await api.slothlet.context.run({}, async () => [await api.calls.writeMember(), (await api.writer.selfReadRg()) ?? null]);
		// As eager reads it: the module reads its write back, the run's `self` reads it at `data.obj2`.
		expect(seen).toEqual(["written", "written"]);
		expect(await api.data.raw()).toEqual(stateOf(makeValues()));
	});

	it("a write the module's setter makes through the captured node when the host assigns to it in a run reaches the instance", async () => {
		await load();
		// The host's change through `api` reaches the instance, and the code it runs acts on the instance as the change
		// does (#1111): plain JS runs the setter once, on the one object.
		const twin = makeValues();
		twin.obj2.hs = "host";
		const seen = await api.slothlet.context.run({}, async () => {
			api.calls.acc.put = "host";
			return api.data.obj2.hs ?? null;
		});
		expect(seen).toBe("host");
		expect(await api.data.raw()).toEqual(stateOf(twin));
	});

	it("the same, in a run opened in another", async () => {
		await load();
		const twin = makeValues();
		twin.obj2.hs = "host";
		const seen = await api.slothlet.context.run({}, () =>
			api.slothlet.context.run({}, async () => {
				api.calls.acc.put = "host";
				return api.data.obj2.hs ?? null;
			})
		);
		expect(seen).toBe("host");
		expect(await api.data.raw()).toEqual(stateOf(twin));
	});
});
