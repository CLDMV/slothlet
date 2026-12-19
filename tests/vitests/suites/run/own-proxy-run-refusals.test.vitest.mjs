/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/own-proxy-run-refusals.test.vitest.mjs
 *	@Date: 2026-12-13T16:55:00-08:00 (1797209700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T23:14:41-08:00 (1797232481)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run cannot keep a copy of a module's own Proxy: every write-shaped change through a run's view of a
 * module-Proxy node is refused with RUN_PROXY_WRITE_REFUSED before the Proxy's change traps run, nothing is kept in the
 * run, and nothing changes in the app (#1394). A run with a tree of its own writes its own tree instead. And a write
 * through a run's view of an instance's inherited accessor lands: the setter runs as the run, and what it writes the run
 * reads back.
 *
 * @description
 * R1: a full run's view's set, definition, removal and prototype set on a module-Proxy node are refused. R2: a nested
 * run's set is refused the same way. R7: with the permission system on, a full run's view is refused the same way. R3: a
 * run the module opens itself is refused the same way. R4: a run with a tree of
 * its own is refused a module-Proxy node's set too — its tree would be a copy of the Proxy. R5: an array node's element.
 * R6: a member whose write would run the Proxy's setter member. A1: a write through a run's view of an instance's
 * inherited accessor lands where the setter puts it, and the plain-object shape beside it answers the same; the same
 * inside a run the module opens itself. A2: a module's own Proxy over a class instance is refused an inherited
 * accessor's write, its traps unheard, and its get trap answers the inherited accessor's read.
 *
 * Fixture: `api_tests/api_test_own_proxy_run`, and `api_test_run_write_copies_extra` as the module that gives a run a tree.
 * @module tests/vitests/suites/run/own-proxy-run-refusals
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_own_proxy_run/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The code a refused write carries. */
const REFUSED = "RUN_PROXY_WRITE_REFUSED";

/** The module-Proxy node's state as it stood before any row wrote it (the `v` getter answers as JSON.stringify reads it). */
const cleanDef = JSON.stringify({ n: 0, b: 0, v: 0 });

/** The array node's state as it stood before any row wrote it. */
const cleanArr = JSON.stringify([0, 1]);

/**
 * What a write made in a run answered, with the module's state and the change traps the Proxy was asked on.
 * @param {function(): *} make - The write.
 * @returns {string} What the write answered, then the module-Proxy node's state and the traps' names.
 */
const outcome = (make) => {
	globalThis.PXCALLS.length = 0;
	let out;
	try {
		out = make();
	} catch (error) {
		out = `refused ${error.code ?? error.name}`;
	}
	return `${typeof out === "string" ? out : JSON.stringify(out)} / ${JSON.stringify(globalThis.PXT.def)} / ${globalThis.PXCALLS.join(",") || "-"}`;
};

describe.each(CONFIGS)("a run cannot keep a copy of a module's own Proxy ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api with every node the rows touch read, and open a full run.
	 * @param {boolean} tree - Whether the run mounts a module, which gives it a tree of its own.
	 * @param {function(object, object): Promise<*>} body - Gets the run's view and the host's api.
	 * @param {boolean} [permissions] - Whether the permission system is on (policy allow, so every allowed write is
	 *   allowed and only the refusals under test refuse).
	 * @returns {Promise<*>} What the body answered.
	 */
	async function withRun(tree, body, permissions = false) {
		const api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			...(permissions ? { permissions: { mode: "on", policy: "allow" } } : {})
		});
		opened.push(api);
		// Every node is read before the run opens, so a lazy build has loaded the modules the run will touch.
		await api.m.def;
		await api.m.inst;
		await api.m.obj;
		await api.m.px;
		await api.k.arr;
		await api.m.inRun;
		return api.slothlet.context.run.self({}, async (view) => {
			if (tree) await api.slothlet.api.add("extra1394", EXTRA, { id: "extra1394" });
			return body(view, api);
		});
	}

	it.each([
		["set", (node) => ((node.n = 5), "made"), (node) => node.n, 0],
		[
			"define",
			(node) => (Object.defineProperty(node, "d1", { value: 1, writable: true, enumerable: true, configurable: true }), "made"),
			(node) => node.d1,
			undefined
		],
		["delete", (node) => (delete node.n, "made"), (node) => "n" in node, true],
		["prototype", (node) => (Object.setPrototypeOf(node, { p: 1 }), "made"), (node) => node.p, undefined]
	])(
		"R1: a full run's view's %s on a module's own Proxy is refused before the Proxy's change traps run",
		async (_op, make, read, plainAnswer) =>
			withRun(false, async (view) => {
				const got = outcome(() => make(view.m.def));
				expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
				// Nothing is kept in the run: the read-back answers what the node held before, and the Proxy's state is the
				// module's still.
				expect(read(view.m.def)).toBe(plainAnswer);
				expect(JSON.stringify(globalThis.PXT.def)).toBe(cleanDef);
			})
	);

	it("R2: a nested run's set is refused the same way", async () =>
		withRun(false, async (view, api) => {
			await api.slothlet.context.run.self({}, async (inner) => {
				const got = outcome(() => ((inner.m.def.n = 5), "made"));
				expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
				expect(inner.m.def.n).toBe(0);
			});
			// The outer run's view reads the module's own value still.
			expect(view.m.def.n).toBe(0);
		}));

	// With the permission system on, the run's view answers through the composition layer the build put over the node,
	// and the refusal must see the module's own Proxy behind it all the same (#1394 round 2).
	it("R7: with permissions on, a full run's view's set, definition, removal and prototype set are refused too", async () =>
		withRun(
			false,
			async (view) => {
				expect(outcome(() => ((view.m.def.n = 5), "made"))).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
				expect(view.m.def.n).toBe(0);
				expect(
					outcome(() => {
						Object.defineProperty(view.m.def, "d2", { value: 1, writable: true, enumerable: true, configurable: true });
						return "made";
					})
				).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
				expect(outcome(() => (delete view.m.def.n, "made"))).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
				expect(
					outcome(() => {
						Object.setPrototypeOf(view.m.def, { p: 1 });
						return "made";
					})
				).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
			},
			true
		));

	it.each([
		["set", "assign", "n", 5, 0],
		["define", "define", "d1", 1, undefined],
		["delete", "delete", "n", undefined, 0],
		["prototype", "prototype", "n", { p: 1 }, 0]
	])("R3: a run the module opens itself, whose %s on a module's own Proxy is refused", async (_op, route, member, value, wantAfter) => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.m.def;
		await api.m.inRun;
		globalThis.PXCALLS.length = 0;
		const got = JSON.parse(await api.m.inRun(["m", "def"], route, member, value));
		expect(got).toEqual({ code: REFUSED, after: wantAfter });
		expect(JSON.stringify(globalThis.PXT.def)).toBe(cleanDef);
		// No change trap of the Proxy's ran (reads may log the get trap of a Proxy that has one).
		expect(globalThis.PXCALLS.every((c) => c === "get")).toBe(true);
	});

	it("R4: a run with a tree of its own is refused a module-Proxy node's set too — its tree would be a copy of it", async () =>
		withRun(true, async (view) => {
			// The tree is a copy of the module's values, and a module's own Proxy answers its members live: a write the
			// tree kept would be a copy of the Proxy, which the run cannot hold. Refused like any run's write, and the
			// module's Proxy is never asked.
			const got = outcome(() => {
				view.m.def.n = 5;
				return view.m.def.n;
			});
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
			expect(view.m.def.n).toBe(0);
		}));

	it("R5: a run's set of an array node's element is refused", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => ((view.k.arr.arr[0] = 9), "made"));
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
			expect(view.k.arr.arr[0]).toBe(0);
			expect(JSON.stringify(globalThis.PXT.arr)).toBe(cleanArr);
			expect(globalThis.PXCALLS.join(",") || "-").toBe("-");
		}));

	it("R6: a run's write that would run a module Proxy node's setter member is refused", async () =>
		withRun(false, async (view) => {
			const got = outcome(() => ((view.m.def.put = 5), "made"));
			expect(got).toBe(`refused ${REFUSED} / ${cleanDef} / -`);
			expect(view.m.def.v).toBe(0);
			expect(JSON.stringify(globalThis.PXT.def)).toBe(cleanDef);
		}));

	it("A1: a write through a full run's view of an instance's inherited accessor lands where the setter puts it", async () =>
		withRun(false, async (view) => {
			// The setter runs as the run, with the view as `this`: what it writes — the backing member — is what the run
			// wrote, and the run reads it back through the accessor and beside it.
			view.m.inst.sx = 5;
			expect(view.m.inst.sx).toBe(5);
			expect(view.m.inst.store).toBe(5);
			view.m.inst.so = 6;
			expect(view.m.inst.store).toBe(6);
			// The instance's other members hold what they held.
			expect(view.m.inst.d).toBe(1);
		}));

	it("A1: after a full run's view's accessor write the instance is as it was", async () =>
		withRun(false, async (view, api) => {
			const inst = await api.m.inst;
			view.m.inst.sx = 5;
			expect(inst.store).toBe(1);
			expect(inst.sx).toBe(1);
		}));

	it("A1: the plain-object shape answers the same inside the run", async () =>
		withRun(false, async (view) => {
			view.m.obj.sx = 5;
			expect(view.m.obj.sx).toBe(5);
			expect(view.m.obj.store).toBe(5);
			view.m.obj.so = 6;
			expect(view.m.obj.store).toBe(6);
		}));

	it("A1: a run the module opens itself, whose accessor write lands where the setter puts it", async () => {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.m.inst;
		await api.m.inRun;
		const got = JSON.parse(await api.m.inRun(["m", "inst"], "assign", "sx", 5));
		expect(got).toEqual({ code: "ok", after: 5 });
		// The instance holds what it held: a full run keeps its writes in the run.
		const inst = await api.m.inst;
		expect(inst.store).toBe(1);
	});

	it("A2: a module's own Proxy over a class instance is refused an inherited accessor's write, its traps unheard", async () =>
		withRun(false, async (view) => {
			// The Proxy's traps answer every operation on the node, the accessor it inherits included: the read first, then
			// a write through the run's view of it is refused like any write to the Proxy, and the class's own setter never
			// runs — nothing of the class's is the run's to run, and nothing is kept in the run.
			globalThis.PXCALLS.length = 0;
			expect(view.m.px.side).toBe(1);
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				view.m.px.side = 7;
				out = "accepted";
			} catch (error) {
				out = `refused ${error.code ?? error.name}`;
			}
			expect(out).toBe(`refused ${REFUSED}`);
			// Nothing reached the Proxy (no change trap ran), and nothing was kept in the run: the read-back is the
			// instance's still.
			expect(globalThis.PXCALLS.join(",") || "-").toBe("-");
			expect(view.m.px.side).toBe(1);
			expect(globalThis.PXT.px.store).toBe(1);
		}));

	it("A2: the Proxy's get trap answers an inherited accessor's read through the run's view", async () =>
		withRun(false, async (view) => {
			globalThis.PXCALLS.length = 0;
			expect(view.m.px.side).toBe(1);
			// The members are read live: the read fell through to the Proxy, whose get trap ran — for the accessor and for
			// the backing member its getter reads, and nothing else.
			expect(globalThis.PXCALLS.length).toBeGreaterThan(0);
			expect(globalThis.PXCALLS.every((c) => c === "get")).toBe(true);
		}));

	it("A2: once the node's load has settled, a write to the module's own Proxy inside the run is refused and its members are read through the Proxy", async () =>
		withRun(false, async (view) => {
			// The first touch of the lazy node may come before its load settles; once it has (the await), the node answers
			// through the Proxy: the members are read live, and the write is refused with nothing kept — the run cannot
			// keep a copy of the module's own Proxy, whichever way the reader reached it.
			const loaded = await view.m.px;
			globalThis.PXCALLS.length = 0;
			expect(loaded.side).toBe(1);
			expect(globalThis.PXCALLS.length).toBeGreaterThan(0);
			expect(globalThis.PXCALLS.every((c) => c === "get")).toBe(true);
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				loaded.side = 7;
				out = "accepted";
			} catch (error) {
				out = `refused ${error.code ?? error.name}`;
			}
			expect(out).toBe(`refused ${REFUSED}`);
			expect(globalThis.PXCALLS.join(",") || "-").toBe("-");
			expect(globalThis.PXT.px.store).toBe(1);
		}));
});
