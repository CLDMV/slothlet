/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/held-handle-fronted-writes.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T18:08:31-08:00 (1797300511)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write through a kept held handle and a write through a node stored in a full run are refused where
 * they land (#1394 round 4).
 *
 * @description
 * F1: a module kept the held handle (`grabHeld()` takes `self.held` while the module runs) and the host calls the
 * captured ops later, outside any call. The write is checked at the held path with the view's reader, and then the
 * change delegates to the node the held node fronts — where it must meet the same writer, not run as a host write.
 * Under a deny policy whose only allow rule is `m.wr.**` → `held.**`, the fronted path (`m.def.**`) denies, so every
 * change-shaped op through the kept handle is refused, the module's state is untouched and the module Proxy's traps
 * are never asked. F2: a full-isolation run stores a node of the instance under its own key and writes through it;
 * nothing of that write may reach the live instance — the run keeps it in its own record, and after the run the
 * instance's node is unchanged and the run's key is gone.
 *
 * Fixtures: `api_tests/api_test_own_proxy_run` (F1 — `m.def` the module's own Proxy with logged write-shaped traps,
 * `m.wr.grabHeld()` the kept handle) and `api_tests/api_test_run_view_r5` (F2 — `data.box`, and
 * `api_test_run_write_copies_extra` to give the run a tree of its own).
 * @module tests/vitests/suites/run/held-handle-fronted-writes
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const PROXY_BASE = path.resolve("api_tests/api_test_own_proxy_run/api");
const RUN_BASE = path.resolve("api_tests/api_test_run_view_r5/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

/** The module-Proxy node's state before any row wrote it (the `v` getter answers as JSON.stringify reads it). */
const cleanDef = JSON.stringify({ n: 0, b: 0, v: 0 });

describe.each(CONFIGS)(
	"a write through a kept held handle meets the same writer at the fronted path ($mode, $runtime)",
	({ mode, runtime }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Boot the api under a deny policy whose only allow rule is the module's to the held path, and hold the module's
		 * Proxy on `held` by the host's own assignment.
		 * @returns {Promise<object>} The api.
		 */
		async function boot() {
			const api = await slothlet({
				base: PROXY_BASE,
				mode,
				runtime,
				silent: true,
				permissions: { mode: "on", policy: "deny", rules: [{ caller: "m.wr.**", target: "held.**", effect: "allow" }] }
			});
			opened.push(api);
			await api.m.def;
			await api.m.wr;
			api.held = api.m.def;
			return api;
		}

		/**
		 * What a change the host made through the kept handle answered, with the module's state and the traps the Proxy
		 * was asked on.
		 * @param {object} grabbed - The ops `grabHeld()` returned.
		 * @param {function(object): *} make - The change.
		 * @returns {Promise<string>} What the change answered, the module-Proxy node's state and the traps' names.
		 */
		async function outcome(grabbed, make) {
			globalThis.PXCALLS.length = 0;
			let out;
			try {
				out = await make(grabbed);
			} catch (error) {
				out = `threw ${error.code ?? error.name}: ${error.message}`;
			}
			const state = JSON.stringify(globalThis.PXT.def);
			const kinds = globalThis.PXCALLS.filter((kind, index) => globalThis.PXCALLS.indexOf(kind) === index);
			return `${out} / ${state} / ${kinds.join(",") || "-"}`;
		}

		it.each([
			["set", (grabbed) => grabbed.set(42)],
			["delete", (grabbed) => grabbed.del()],
			["preventExtensions", (grabbed) => grabbed.close()],
			["seal", (grabbed) => grabbed.seal()],
			["freeze", (grabbed) => grabbed.freeze()],
			["setPrototypeOf", (grabbed) => grabbed.proto({})]
		])("%s through the kept handle is refused at the fronted path, and the module's state is untouched", async (op, make) => {
			const api = await boot();
			const grabbed = await api.m.wr.grabHeld();
			const got = await outcome(grabbed, make);
			expect(got.startsWith("threw PERMISSION_DENIED")).toBe(true);
			expect(got.endsWith(` / ${cleanDef} / -`)).toBe(true);
			expect(api.held.n).toBe(0);
		});

		it("a definition of a new member through the kept handle lands where the same definition through the fronted node lands", async () => {
			const api = await boot();
			const grabbed = await api.m.wr.grabHeld();
			const got = await outcome(grabbed, (g) => (g.define(42), "made"));
			// A member that does not exist yet takes over nothing, so the fronted node's own write rules allow it —
			// as the same definition by the module executing would be. It lands on the module's object through the
			// fronted node's traps (its Proxy is asked), as any write through held lands where the same write through
			// the fronted node lands (#1394 round 3).
			expect(got).toBe(`made / ${JSON.stringify({ n: 0, b: 0, v: 0, dn: 42 })} / defineProperty`);
			expect(api.held.dn).toBe(42);
		});
	}
);

describe.each(CONFIGS)("a write through a node a full run stored is kept in the run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Boot the api and run one full-isolation run whose body stores `data.box` under the run's own key and writes
	 * through it.
	 * @param {function(object): void} write - The write the run makes through the stored node.
	 * @returns {Promise<object>} The api, after the run is over.
	 */
	async function bootAndRun(write) {
		const api = await slothlet({ base: RUN_BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.box;
		await api.slothlet.context.run.self({ who: "r" }, async (view) => {
			await api.slothlet.api.add("extra1394F2", EXTRA, { id: "extra1394F2" });
			view.x = view.data.box;
			write(view);
		});
		return api;
	}

	it("a set through the stored node stays in the run", async () => {
		const api = await bootAndRun((view) => {
			view.x.n = 5;
		});
		expect(api.data.box.n).toBe(0);
		expect(api.x).toBeUndefined();
	});

	it("a definition through the stored node stays in the run", async () => {
		const api = await bootAndRun((view) => {
			Object.defineProperty(view.x, "dn", { value: 5, writable: true, enumerable: true, configurable: true });
		});
		expect(api.data.box.dn).toBeUndefined();
		expect(api.data.box.n).toBe(0);
		expect(api.x).toBeUndefined();
	});

	it("a removal through the stored node stays in the run", async () => {
		const api = await bootAndRun((view) => {
			delete view.x.n;
		});
		expect(api.data.box.n).toBe(0);
		expect(api.x).toBeUndefined();
	});
});
