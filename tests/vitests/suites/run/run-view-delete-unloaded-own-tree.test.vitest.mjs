/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-delete-unloaded-own-tree.test.vitest.mjs
 *	@Date: 2026-12-12T09:58:20-08:00 (1797098300)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:58:20-08:00 (1797098300)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A delete a full-isolation run makes on a folder that has not loaded yet stays in the run.
 *
 * @description
 * A run with its own tree (`view.slothlet.api.add()` inside a `full` isolation run) deletes `deep.alpha`, a member of a
 * folder the run reads but does not own. The run reads it gone and the instance keeps it, whether the host deletes
 * through the run's view or module code deletes through `self`, whether the folder was loaded before the run or not, and
 * after the run has ended. A later run starts with the member in place. A write and a definition made the same way are
 * the controls, and the host's own delete through `api` while the run is open is made on the instance.
 *
 * Every expected value is what the same steps give on plain objects. Eager and lazy, async and live, permissions off and
 * on.
 *
 * Fixture: `api_tests/api_test_queued_delete_in_run`, and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 *
 * @module tests/vitests/suites/run/run-view-delete-unloaded-own-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_queued_delete_in_run/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const RULES = [
	{ caller: "reader.**", target: "deep.**:write", effect: "allow" },
	{ caller: "reader.**", target: "deep:write", effect: "allow" }
];

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow", rules: RULES } }]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

/**
 * The same steps on plain objects: what a delete answers and what is left.
 * @returns {{deleted: boolean, run: string, instance: string}} The answers.
 */
function plainDelete() {
	const instance = { deep: { alpha: () => 1, beta: () => 2 } };
	const run = { deep: { ...instance.deep } };
	const deleted = delete run.deep.alpha;
	return { deleted, run: typeof run.deep.alpha, instance: typeof instance.deep.alpha };
}

describe.each(CONFIGS)(
	"a delete in a run with a tree of its own stays in the run ($mode, $runtime, $label)",
	({ mode, runtime, options }) => {
		/** @type {object|null} The instance under test. */
		let api = null;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture; load `deep` first when asked.
		 * @param {boolean} loaded - Whether `deep` loads before the run.
		 * @returns {Promise<object>} The api.
		 */
		async function load(loaded) {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation: "full" }, ...options });
			await api.reader.warm();
			if (loaded) await api.deep.beta();
			return api;
		}

		/**
		 * What the instance holds of `deep.<key>`, after loading the folder.
		 * @param {string} key - The member.
		 * @returns {Promise<string>} Its type.
		 */
		async function onInstance(key) {
			await api.deep.beta();
			return typeof api.deep[key];
		}

		/**
		 * Run `fn` with the run's view, after the run has mounted a module so it has a tree of its own.
		 * @param {function(object): Promise<*>} fn - The run's work.
		 * @returns {Promise<*>} What it returns.
		 */
		function inView(fn) {
			return api.slothlet.context.scope({
				context: {},
				isolation: "full",
				self: true,
				fn: async (view) => {
					await view.slothlet.api.add("extra", EXTRA, { id: "extra" });
					return fn(view);
				}
			});
		}

		/**
		 * Run `fn` in a run with a tree of its own, for module code that works through `self`.
		 * @param {function(): Promise<*>} fn - The run's work.
		 * @returns {Promise<*>} What it returns.
		 */
		function inRun(fn) {
			return api.slothlet.context.scope({
				context: {},
				isolation: "full",
				fn: async () => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					return fn();
				}
			});
		}

		describe.each([false, true])("folder loaded before the run: %s", (loaded) => {
			it("the host's delete through the run's view is gone in the run and kept on the instance, during and after the run", async () => {
				await load(loaded);
				const twin = plainDelete();
				const inside = await inView(async (view) => {
					const deleted = delete view.deep.alpha;
					await view.deep.beta();
					const during = typeof view.deep.alpha;
					const listed = Object.keys(view.deep).includes("alpha");
					await new Promise((resolve) => setTimeout(resolve, 0));
					return { deleted, during, listed, later: typeof view.deep.alpha };
				});
				expect(inside.deleted).toBe(twin.deleted);
				expect(inside.during).toBe(twin.run);
				expect(inside.later).toBe(twin.run);
				expect(inside.listed).toBe(false);
				// The instance, read after the run has ended.
				expect(await onInstance("alpha")).toBe(twin.instance);
				expect(await api.deep.alpha()).toBe(1);
			});

			it("module code's delete through self is gone in the run and kept on the instance, during and after the run", async () => {
				await load(loaded);
				const twin = plainDelete();
				const inside = await inRun(async () => {
					const deleted = await api.reader.drop();
					return { deleted, during: await api.reader.look("alpha") };
				});
				expect(inside.deleted).toBe(twin.deleted);
				expect(inside.during).toBe(twin.run);
				expect(await onInstance("alpha")).toBe(twin.instance);
				expect(await api.deep.alpha()).toBe(1);
			});

			it("a run that starts after the delete has the member", async () => {
				await load(loaded);
				await inView(async (view) => {
					delete view.deep.alpha;
					await view.deep.beta();
				});
				const next = await inView(async (view) => {
					await view.deep.beta();
					return typeof view.deep.alpha;
				});
				expect(next).toBe("function");
			});

			it("a nested run's delete through its view is gone in that run and kept on the instance", async () => {
				await load(loaded);
				const twin = plainDelete();
				const seen = await inView(async () =>
					api.slothlet.context.scope({
						context: {},
						isolation: "full",
						self: true,
						fn: async (inner) => {
							await inner.slothlet.api.add("extra2", EXTRA, { id: "extra2" });
							const deleted = delete inner.deep.alpha;
							await inner.deep.beta();
							return { deleted, during: typeof inner.deep.alpha };
						}
					})
				);
				expect(seen.deleted).toBe(twin.deleted);
				expect(seen.during).toBe(twin.run);
				expect(await onInstance("alpha")).toBe(twin.instance);
			});

			it("a delete after a write and a definition through the view removes only that member, and the instance holds none of the three changes", async () => {
				await load(loaded);
				const inside = await inView(async (view) => {
					view.deep.gamma = 3;
					Object.defineProperty(view.deep, "delta", { value: 4, writable: true, enumerable: true, configurable: true });
					delete view.deep.alpha;
					await view.deep.beta();
					return { gamma: view.deep.gamma, delta: view.deep.delta, alpha: typeof view.deep.alpha, beta: typeof view.deep.beta };
				});
				expect(inside).toEqual({ gamma: 3, delta: 4, alpha: "undefined", beta: "function" });
				expect(await onInstance("alpha")).toBe("function");
				expect(await onInstance("gamma")).toBe("undefined");
				expect(await onInstance("delta")).toBe("undefined");
			});

			it("control: a write and a definition through the view stay in the run", async () => {
				await load(loaded);
				const inside = await inView(async (view) => {
					view.deep.gamma = 3;
					Object.defineProperty(view.deep, "delta", { value: 4, writable: true, enumerable: true, configurable: true });
					await view.deep.beta();
					return { gamma: view.deep.gamma, delta: view.deep.delta };
				});
				expect(inside).toEqual({ gamma: 3, delta: 4 });
				expect(await onInstance("gamma")).toBe("undefined");
				expect(await onInstance("delta")).toBe("undefined");
			});

			it("control: a write and a definition by module code through self stay in the run", async () => {
				await load(loaded);
				const inside = await inRun(async () => {
					await api.reader.write();
					await api.reader.define();
					return { gamma: await api.reader.look("gamma"), delta: await api.reader.look("delta") };
				});
				expect(inside).toEqual({ gamma: "number", delta: "number" });
				expect(await onInstance("gamma")).toBe("undefined");
				expect(await onInstance("delta")).toBe("undefined");
			});

			it("control: the host's own delete through api while a run is open is made on the instance", async () => {
				await load(loaded);
				const deleted = await inView(async () => delete api.deep.alpha);
				expect(deleted).toBe(true);
				expect(await onInstance("alpha")).toBe("undefined");
			});
		});
	}
);
