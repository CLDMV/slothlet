/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-view-own-run.test.vitest.mjs
 *	@Date: 2026-12-09T19:33:05-08:00 (1796873585)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T20:47:03-08:00 (1796878023)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run's view acts for its own run, whichever run's code uses it (#1277).
 *
 * @description
 * Inside a run, a nested run's code uses the parent's view. The view is the parent's own: what it writes lands in the
 * parent's tree, what it reads is the parent's, and it is a different object from the nested run's view of the same
 * node. The nested run starts as the parent as the parent was when the nested run opened, so the parent's later writes
 * do not reach it, and its own writes do not reach the parent. Every row is the answer plain objects give, read inside
 * the nested run, in the parent once the nested run ended, and on the instance once every run ended. The nested run is
 * tried with a tree of its own (it mounted a module) and without.
 *
 * Fixture: `api_tests/api_test_run_write_copies` (`data.obj.x` is 7, `data.obj2` is `{ a: 1 }`), and
 * `api_test_run_write_copies_extra` as the module a run mounts to get a tree of its own.
 * @module tests/vitests/suites/run/run-nested-view-own-run
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_write_copies/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NESTED = [
	{ name: "with a tree of its own", tree: true },
	{ name: "without a tree of its own", tree: false }
];

describe("the plain answers each row reads", () => {
	it("answers as plain objects do", () => {
		const instance = { obj: { x: 7 }, obj2: { a: 1 } };
		const parent = structuredClone(instance);
		const inner = structuredClone(parent);
		parent.obj.x = 55;
		expect([inner.obj.x, parent.obj.x, instance.obj.x]).toEqual([7, 55, 7]);
		inner.obj.x = 33;
		expect([inner.obj.x, parent.obj.x]).toEqual([33, 55]);
		expect(parent.obj === inner.obj).toBe(false);
		Object.freeze(parent.obj2);
		expect([Object.isFrozen(parent.obj2), Object.isFrozen(inner.obj2), Object.isFrozen(instance.obj2)]).toEqual([true, false, false]);
	});
});

describe.each(CONFIGS)("a parent run's view used by a nested run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture, and the `data` module a lazy instance leaves unloaded until it is read.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.raw();
		return api;
	}

	/**
	 * Open a run with a tree of its own, and run `fn` in it.
	 * @param {object} api - The api.
	 * @param {function(object): Promise<*>} fn - Gets the run's view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	function parentRun(api, fn) {
		return api.slothlet.context.run.self({}, async (view) => {
			await api.slothlet.api.add("extraParent1277", EXTRA, { id: "extraParent1277" });
			return fn(view);
		});
	}

	/**
	 * Open a nested run, giving it a tree of its own when asked, and run `fn` in it.
	 * @param {object} api - The api.
	 * @param {boolean} tree - Whether the nested run mounts a module.
	 * @param {function(object): Promise<*>} fn - Gets the nested run's view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	function nestedRun(api, tree, fn) {
		return api.slothlet.context.run.self({}, async (inner) => {
			if (tree) await api.slothlet.api.add("extraInner1277", EXTRA, { id: "extraInner1277" });
			return fn(inner);
		});
	}

	describe.each(NESTED)("the nested run $name", ({ tree }) => {
		it("a write through the parent's view lands in the parent", async () => {
			const api = await load();
			const out = await parentRun(api, async (view) => {
				const inside = await nestedRun(api, tree, async (inner) => {
					view.data.obj.x = 55;
					return [inner.data.obj.x, view.data.obj.x];
				});
				return { inside, parent: view.data.obj.x };
			});
			expect(out.inside).toEqual([7, 55]);
			expect(out.parent).toBe(55);
			expect(api.data.obj.x).toBe(7);
		});

		it("the nested run's own write does not show through the parent's view", async () => {
			const api = await load();
			const out = await parentRun(api, async (view) => {
				const inside = await nestedRun(api, tree, async (inner) => {
					inner.data.obj.x = 33;
					return [inner.data.obj.x, view.data.obj.x];
				});
				return { inside, parent: view.data.obj.x };
			});
			expect(out.inside).toEqual([33, 7]);
			expect(out.parent).toBe(7);
			expect(api.data.obj.x).toBe(7);
		});

		it("the two views are different objects, and each is the same object each time", async () => {
			const api = await load();
			const out = await parentRun(api, async (view) => {
				const inside = await nestedRun(api, tree, async (inner) => [
					view.data.obj === inner.data.obj,
					view.data.obj === view.data.obj,
					inner.data.obj === inner.data.obj
				]);
				return { inside, parent: view.data.obj === view.data.obj };
			});
			expect(out.inside).toEqual([false, true, true]);
			expect(out.parent).toBe(true);
			expect(api.data.obj === api.data.obj).toBe(true);
		});

		it("a freeze through the parent's view closes the parent's node and not the nested run's", async () => {
			const api = await load();
			const out = await parentRun(api, async (view) => {
				const inside = await nestedRun(api, tree, async (inner) => {
					Object.freeze(view.data.obj2);
					return [Object.isFrozen(view.data.obj2), Object.isFrozen(inner.data.obj2)];
				});
				return { inside, parent: Object.isFrozen(view.data.obj2) };
			});
			expect(out.inside).toEqual([true, false]);
			expect(out.parent).toBe(true);
			expect(Object.isFrozen(api.data.obj2)).toBe(false);
		});

		it("a freeze through the nested run's view leaves the parent's node open", async () => {
			const api = await load();
			const out = await parentRun(api, async (view) => {
				const inside = await nestedRun(api, tree, async (inner) => {
					Object.freeze(inner.data.obj2);
					return [Object.isFrozen(view.data.obj2), Object.isFrozen(inner.data.obj2)];
				});
				return { inside, parent: Object.isFrozen(view.data.obj2) };
			});
			expect(out.inside).toEqual([false, true]);
			expect(out.parent).toBe(false);
			expect(Object.isFrozen(api.data.obj2)).toBe(false);
		});

		it("the nested run reads the parent as of its own start, not the parent's later writes", async () => {
			const api = await load();
			const out = await parentRun(api, async (view) => {
				let go;
				let opened;
				const gate = new Promise((resolve) => (go = resolve));
				const ready = new Promise((resolve) => (opened = resolve));
				const nested = nestedRun(api, tree, async (inner) => {
					opened();
					await gate;
					return inner.data.obj.x;
				});
				// The nested run has its tree (when it gets one) before the parent writes.
				await ready;
				view.data.obj.x = 66;
				go();
				return { inside: await nested, parent: view.data.obj.x };
			});
			expect(out.inside).toBe(7);
			expect(out.parent).toBe(66);
			expect(api.data.obj.x).toBe(7);
		});
	});

	it("a partial scope inside a full run writes through its self to the instance, and the outer run's view keeps what it read", async () => {
		const api = await load();
		const out = await api.slothlet.context.run.self({}, async (view) => {
			const inside = await api.slothlet.context.scope({
				context: {},
				isolation: "partial",
				fn: () => api.writer.evalCold("(self.data.obj.x = 9, self.data.obj.x)")
			});
			return { inside, parent: view.data.obj.x };
		});
		expect(out.inside).toBe(9);
		// The outer run reads the instance as of its start.
		expect(out.parent).toBe(7);
		expect(api.data.obj.x).toBe(9);
	});
});
