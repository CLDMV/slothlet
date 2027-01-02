/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-calls-own-run.test.vitest.mjs
 *	@Date: 2026-12-09T21:30:00-08:00 (1796880600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T21:30:00-08:00 (1796880600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What runs through a run's view runs for that run, and a partial scope's self is the instance's (#1277).
 *
 * @description
 * A member called, read or written through a run's view runs with that run's `self` and context, whichever run's code
 * made the call: a method, a getter or a setter whose body uses `self`, and a hook fired by the call. Every row states the
 * answer plain objects give, read inside the nested run, in the parent once the nested run ended, and on the instance once
 * every run ended. The nested run is tried with a tree of its own (it mounted a module) and without. A partial scope
 * opened inside a full run (with and without a tree of the outer run's own) writes the instance through `self` as it does
 * outside a run, and a full run opened inside it starts from the instance.
 *
 * Fixture: `api_tests/api_test_run_view_calls` (`data.obj.x` is 7; `readX`, `writeX`, `box`, `acc` and `who` use `self` and
 * the context), and `api_test_run_write_copies_extra` as the module a run mounts to get a tree of its own.
 * @module tests/vitests/suites/run/run-view-calls-own-run
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_calls/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const NESTED = [
	{ name: "with a tree of its own", tree: true },
	{ name: "without a tree of its own", tree: false }
];

describe.each(CONFIGS)("a call through a run's view runs for that run ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Load the fixture, and the `data` module a lazy instance leaves unloaded until it is read.
	 * @param {boolean} [warm=true] - Whether to load `data` first.
	 * @returns {Promise<object>} The api.
	 */
	async function load(warm = true) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, hook: { enabled: true } });
		opened.push(api);
		if (warm) await api.data.readX();
		return api;
	}

	/**
	 * Open a run (with a tree of its own when asked), and run `fn` in it.
	 * @param {object} api - The api.
	 * @param {object} context - The run's context.
	 * @param {boolean} tree - Whether the run mounts a module.
	 * @param {string} id - The mounted module's id.
	 * @param {function(object): Promise<*>} fn - Gets the run's view.
	 * @returns {Promise<*>} What `fn` answered.
	 */
	function openRun(api, context, tree, id, fn) {
		return api.slothlet.context.run.self(context, async (view) => {
			if (tree) await api.slothlet.api.add(id, EXTRA, { id });
			return fn(view);
		});
	}

	describe.each(NESTED)("the nested run $name", ({ tree }) => {
		/**
		 * Parent A writes 55, nested B writes 33 (its own), then `body` runs in B with both views.
		 * @param {function(object, object, object): *} body - Gets the parent's view, the nested view and the api.
		 * @param {object} [contexts] - The two runs' contexts.
		 * @returns {Promise<object>} What `body` answered, A's `x` after B, and the instance's.
		 */
		async function scenario(body, contexts = { a: {}, b: {} }) {
			const api = await load();
			const out = await openRun(api, contexts.a, true, "extraParent1277", async (view) => {
				view.data.obj.x = 55;
				const inside = await openRun(api, contexts.b, tree, "extraInner1277", async (inner) => {
					inner.data.obj.x = 33;
					return body(view, inner, api);
				});
				return { inside, parent: view.data.obj.x, parentCalled: view.data.readX() };
			});
			return { ...out, instance: api.data.readX() };
		}

		it("a method that uses self, called through the parent's view, reads the parent's world", async () => {
			const out = await scenario((view, inner) => [view.data.box.read(), inner.data.box.read(), view.data.readX(), inner.data.readX()]);
			expect(out.inside).toEqual([55, 33, 55, 33]);
			expect([out.parent, out.parentCalled, out.instance]).toEqual([55, 55, 7]);
		});

		it("a getter that uses self, read through the parent's view, reads the parent's world", async () => {
			const out = await scenario((view, inner) => [view.data.acc.viaSelf, inner.data.acc.viaSelf]);
			expect(out.inside).toEqual([55, 33]);
			expect([out.parent, out.parentCalled, out.instance]).toEqual([55, 55, 7]);
		});

		it("a method that writes through self, called through the parent's view, writes the parent's world", async () => {
			const out = await scenario((view, inner) => {
				const wrote = view.data.box.write(66);
				return [wrote, inner.data.obj.x, view.data.obj.x];
			});
			expect(out.inside).toEqual([66, 33, 66]);
			expect([out.parent, out.parentCalled, out.instance]).toEqual([66, 66, 7]);
		});

		it("a function that writes through self, called through the parent's view, writes the parent's world", async () => {
			const out = await scenario((view, inner) => {
				const wrote = view.data.writeX(44);
				return [wrote, inner.data.obj.x, view.data.obj.x];
			});
			expect(out.inside).toEqual([44, 33, 44]);
			expect([out.parent, out.parentCalled, out.instance]).toEqual([44, 44, 7]);
		});

		it("a setter that uses self, assigned through the parent's view, writes the parent's world", async () => {
			const out = await scenario((view, inner) => {
				view.data.acc.viaSelf = 77;
				return [inner.data.obj.x, view.data.obj.x, view.data.acc.viaSelf];
			});
			expect(out.inside).toEqual([33, 77, 77]);
			expect([out.parent, out.parentCalled, out.instance]).toEqual([77, 77, 7]);
		});

		it("the context a call through the parent's view sees is the parent's", async () => {
			const out = await scenario((view, inner) => [view.data.who(), inner.data.who()], { a: { who: "A" }, b: { who: "B" } });
			expect(out.inside).toEqual(["A", "B"]);
			expect([out.parent, out.parentCalled, out.instance]).toEqual([55, 55, 7]);
		});

		it("a hook the parent registered, fired by a call through the parent's view, sees the parent's context", async () => {
			const api = await load();
			const seen = [];
			const out = await openRun(api, { who: "A" }, true, "extraParent1277", async (view) => {
				api.slothlet.hook.on("data.who:before", () => {
					seen.push(api.data.whoElse());
				});
				const inside = await openRun(api, { who: "B" }, tree, "extraInner1277", async (inner) => {
					const viaParent = view.data.who();
					const viaInner = inner.data.who();
					return [viaParent, viaInner, seen.slice()];
				});
				return { inside, parent: view.data.who(), seen: seen.slice() };
			});
			expect(out.inside).toEqual(["A", "B", ["A", "B"]]);
			expect(out.parent).toBe("A");
			expect(out.seen).toEqual(["A", "B", "A"]);
		});
	});

	describe.each([
		{ name: "with a tree of its own", tree: true },
		{ name: "without a tree of its own", tree: false }
	])("a partial scope inside a full run $name", ({ tree }) => {
		it("the module's write through self reaches the instance, not the outer run", async () => {
			const api = await load();
			const out = await openRun(api, {}, tree, "extraOuter1277", async (view) => {
				const inside = await api.slothlet.context.scope({
					context: {},
					isolation: "partial",
					fn: () => api.data.writeX(9)
				});
				return { inside, parent: view.data.obj.x };
			});
			expect(out.inside).toBe(9);
			expect(out.parent).toBe(7);
			expect(api.data.readX()).toBe(9);
		});

		it("a full run opened inside it starts from the instance, not the outer run's write", async () => {
			const api = await load();
			const out = await openRun(api, {}, tree, "extraOuter1277", async (view) => {
				view.data.obj.x = 55;
				const inside = await api.slothlet.context.scope({
					context: {},
					isolation: "partial",
					fn: () => api.slothlet.context.run.self({}, async (inner) => inner.data.obj.x)
				});
				return { inside, parent: view.data.obj.x };
			});
			expect(out.inside).toBe(7);
			expect(out.parent).toBe(55);
			expect(api.data.readX()).toBe(7);
		});
	});

	if (mode === "lazy") {
		describe.each(NESTED)(
			"after a restart in the parent run, a lazy module a nested run $name materializes through the parent's view",
			({ tree }) => {
				it("is the parent's, inside the nested run and after it", async () => {
					const api = await load(false);
					const out = await openRun(api, {}, true, "extraParent1277", async (view) => {
						await api.slothlet.restart();
						const inside = await openRun(api, {}, tree, "extraInner1277", async () => {
							const x = await view.data.obj.x;
							return [x, typeof view.data];
						});
						return { inside, parent: [await view.data.obj.x, typeof view.data] };
					});
					expect(out.inside).toEqual([7, "object"]);
					expect(out.parent).toEqual([7, "object"]);
				});

				it("a call through the parent's view that materializes it answers the parent's world and leaves a real node", async () => {
					const api = await load(false);
					const out = await openRun(api, {}, true, "extraParent1277", async (view) => {
						await api.slothlet.restart();
						const inside = await openRun(api, {}, tree, "extraInner1277", async () => [await view.data.readX(), typeof view.data]);
						return { inside, parent: [await view.data.readX(), typeof view.data, await view.data.obj.x] };
					});
					expect(out.inside).toEqual([7, "object"]);
					expect(out.parent).toEqual([7, "object", 7]);
				});
			}
		);
	}
});
