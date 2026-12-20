/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/runtime/root-assigned-value.test.vitest.mjs
 *	@Date: 2026-12-20T02:31:48-08:00 (1797762708)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:02:19-08:00 (1797764539)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A value written at the root of the api is the value itself (#1787): the host's `api.x = o` and a module's
 * `self.x = o` hold the object as a live view of it, as one written below the root is, outside runs and in a run that has
 * a tree of its own. A change made to the object later reads through the root, a write through the root reaches the
 * object, an array, a class instance and a `Map` work as themselves, and a frozen, sealed or non-extensible value refuses
 * what the value refuses. Each row runs with permissions off and on, eager and lazy, on both runtimes.
 *
 * Fixture: `api_tests/api_test_root_assigned_value`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_root_assigned_value");
const BASE = path.join(FIXTURE, "api");
const EXT = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_stored_node_reference/mods/ext");

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of ["off", "on"]) CONFIGS.push({ mode, runtime, permissions });

/**
 * A class whose instances the rows store.
 */
class Counter {
	/**
	 * The count the instance holds.
	 * @returns {number} The count.
	 */
	count() {
		return this.k;
	}
}

/**
 * Run a step and report whether it threw a `TypeError`, so a refusal reads as data.
 * @param {function(): *} step - The step.
 * @returns {*} What it answered, or `"TypeError"`.
 */
function refused(step) {
	try {
		return step();
	} catch (error) {
		return error instanceof TypeError ? "TypeError" : `threw ${error?.code ?? error}`;
	}
}

describe.each(CONFIGS)(
	"a value written at the root is the value itself — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
		});

		/**
		 * Load the fixture, with its module loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(permissions === "on" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			await api.holder.store("warm", 0);
			return api;
		}

		/**
		 * Run the steps outside runs and in a run that has a tree of its own.
		 * @param {function(): *} steps - The steps.
		 * @returns {Promise<{outside: *, tree: *}>} What each answered.
		 */
		async function places(steps) {
			const outside = await steps();
			const tree = await api.slothlet.context.run.self({}, async () => {
				await api.slothlet.api.add("ext", EXT);
				return steps();
			});
			return { outside, tree };
		}

		describe("the host's write", () => {
			it("reads a change made to the object later, and a write through the root reaches the object", async () => {
				await load();
				const answers = await places(() => {
					const o = { a: 1 };
					api.x = o;
					o.a = 2;
					const seen = api.x.a;
					api.x.a = 3;
					return [seen, o.a];
				});
				expect(answers).toEqual({ outside: [2, 3], tree: [2, 3] });
			});

			it("holds an array, a class instance and a Map as themselves", async () => {
				await load();
				const answers = await places(() => {
					const list = [{ a: 1 }];
					api.list = list;
					list.push(2);
					api.list[0].a = 5;
					const counter = new Counter();
					counter.k = 1;
					api.counter = counter;
					counter.k = 2;
					const map = new Map();
					api.map = map;
					map.set(1, 2);
					api.map.set(3, 4);
					return [api.list.length, list[0].a, api.counter.count(), api.counter instanceof Counter, api.map.get(1), map.get(3)];
				});
				expect(answers).toEqual({ outside: [2, 5, 2, true, 2, 4], tree: [2, 5, 2, true, 2, 4] });
			});

			it("refuses what a frozen, a sealed and a non-extensible value refuses", async () => {
				await load();
				const answers = await places(() => {
					api.frozen = Object.freeze({ a: 1 });
					const sealed = Object.seal({ m: { a: 1 } });
					api.sealed = sealed;
					api.sealed.m.a = 2;
					api.closed = Object.preventExtensions({ a: 1 });
					return [
						refused(() => (api.frozen.a = 2)),
						Object.isFrozen(api.frozen),
						api.frozen.a,
						sealed.m.a,
						refused(() => delete api.sealed.m),
						Object.isSealed(api.sealed),
						refused(() => (api.closed.b = 1)),
						Object.isExtensible(api.closed)
					];
				});
				const expected = ["TypeError", true, 1, 2, "TypeError", true, "TypeError", false];
				expect(answers).toEqual({ outside: expected, tree: expected });
			});

			it("freezing the value through the root freezes the object", async () => {
				await load();
				const answers = await places(() => {
					const o = { a: 1 };
					api.thawed = o;
					Object.freeze(api.thawed);
					return [Object.isFrozen(o)];
				});
				expect(answers).toEqual({ outside: [true], tree: [true] });
			});
		});

		describe("a module's write through self", () => {
			it("reads a change made to the object later, and a write through the root reaches the object", async () => {
				await load();
				const answers = await places(async () => {
					const o = { a: 1 };
					await api.holder.store("kept", o);
					o.a = 2;
					const seen = await api.holder.read("kept", "a");
					const written = await api.holder.write("kept", "a", 3);
					return [seen, written, o.a];
				});
				const expected = [2, { ok: true, value: 3 }, 3];
				expect(answers).toEqual({ outside: expected, tree: expected });
			});

			it("refuses what a frozen, a sealed and a non-extensible value refuses", async () => {
				await load();
				const answers = await places(async () => {
					await api.holder.store("frozen", Object.freeze({ a: 1 }));
					const sealed = Object.seal({ m: 1 });
					await api.holder.store("sealed", sealed);
					await api.holder.store("closed", Object.preventExtensions({ a: 1 }));
					return [
						await api.holder.write("frozen", "a", 2),
						await api.holder.integrity("frozen"),
						await api.holder.write("sealed", "m", 2),
						sealed.m,
						await api.holder.remove("sealed", "m"),
						await api.holder.write("closed", "b", 1),
						await api.holder.integrity("closed")
					];
				});
				const expected = [
					{ ok: false, error: "TypeError" },
					{ frozen: true, sealed: true, extensible: false },
					{ ok: true, value: 2 },
					2,
					{ ok: false, error: "TypeError" },
					{ ok: false, error: "TypeError" },
					{ frozen: false, sealed: false, extensible: false }
				];
				expect(answers).toEqual({ outside: expected, tree: expected });
			});
		});
	}
);
