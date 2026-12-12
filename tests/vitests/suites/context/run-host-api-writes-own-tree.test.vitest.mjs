/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-host-api-writes-own-tree.test.vitest.mjs
 *	@Date: 2026-11-30T21:22:26-08:00 (1796102546)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:19:48-08:00 (1796113188)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host's member writes through `api` in a run that has a tree of its own reach the instance (#1111).
 * @description
 * Inside a run, `api` is the instance's api, and a host that uses it there chooses not to be isolated: a member it sets,
 * defines or deletes through `api`, at the root or at any depth, reaches the instance and is kept after the run, also
 * once the run has a tree of its own (an `api.slothlet.api.add()` in the run), and also on a lazy node nothing has
 * loaded yet. The write is made in the run's tree too, at the same path: reads and calls through `api` in the run answer
 * from the run's tree, so they see the host's write as plain JS does, and a module the run mounted or removed is seen
 * through `api` in the run.
 *
 * Module code's `self`, and the run's own view the host gets from `run.self()`, stay isolated: what they change stays in
 * the run.
 *
 * Every write runs once through `api` and once on a plain-JS twin of the module's values (`lib/values.mjs`); the twin's
 * answers are the expected ones. Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_run_host_api_writes` (the values of `api_test_run_write_copies`), and
 * `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/context/run-host-api-writes-own-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeValues, stateOf } from "../../../../api_tests/api_test_run_write_copies/lib/values.mjs";

const BASE = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..", "api_test_run_host_api_writes", "api");
const EXTRA = path.resolve(TEST_DIRS.API_TEST_SELF_WRITE_REACH, "..", "api_test_run_write_copies_extra", "api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			[
				"permissions on",
				{ permissions: { mode: "on", policy: "allow", rules: [{ caller: "writer.**", target: "data.**:write", effect: "allow" }] } }
			]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

// name → [the host's write through `api` and what it reads back, the read made after the run]
const WRITES = {
	setMember: ["(self.data.cfg.n = 2, self.data.cfg.n)", "self.data.cfg.n"],
	setNested: ["(self.data.cfg.nested.a = 2, self.data.cfg.nested.a)", "self.data.cfg.nested.a"],
	newObject: ["(self.data.cfg.fresh = { k: { d: 1 } }, self.data.cfg.fresh.k.d)", "self.data.cfg.fresh.k.d"],
	define: [
		"(Object.defineProperty(self.data.cfg, 'd', { value: 3, writable: true, enumerable: true, configurable: true }), self.data.cfg.d)",
		"self.data.cfg.d"
	],
	deleteNested: ["(delete self.data.cfg.nested.a, ['a' in self.data.cfg.nested, self.data.cfg.nested.a])", "'a' in self.data.cfg.nested"],
	objectMember: ["(self.data.obj.x = 8, [self.data.obj.x, self.data.obj.twice])", "self.data.obj.x"],
	methodSeesWrite: ["(self.data.obj.x = 8, [self.data.obj.x, self.data.obj.method(), self.data.obj.twice])", "self.data.obj.x"],
	instanceField: ["(self.data.inst.field = 5, [self.data.inst.field, self.data.inst.label()])", "self.data.inst.field"],
	instanceDelete: ["(delete self.data.inst.size, ['size' in self.data.inst, self.data.inst.size])", "self.data.inst.size"],
	arrayPush: ["(self.data.cfg.list.push(3), [self.data.cfg.list.length, [...self.data.cfg.list]])", "self.data.cfg.list.length"],
	functionMember: ["(self.data.fn.extra = 'changed', self.data.fn.extra)", "self.data.fn.extra"]
};

// Writes made in lazy mode to a node nothing has loaded yet (no read back: a node not loaded answers a sync read with its
// loading stand-in).
const COLD_WRITES = {
	setMember: ["self.data.cfg.n = 2", "self.data.cfg.n"],
	setNested: ["self.data.cfg.nested.a = 2", "self.data.cfg.nested.a"],
	deleteNested: ["delete self.data.cfg.nested.a", "'a' in self.data.cfg.nested"],
	define: [
		"Object.defineProperty(self.data.cfg, 'd', { value: 3, writable: true, enumerable: true, configurable: true })",
		"self.data.cfg.d"
	],
	objectMember: ["self.data.obj.x = 8", "self.data.obj.x"],
	functionMember: ["self.data.fn.extra = 'changed'", "self.data.fn.extra"]
};

/**
 * Run `src` on a plain-JS twin of the module's values.
 * @param {string} src - The expression.
 * @param {object} [data=makeValues()] - The twin.
 * @returns {*} Its value.
 */
function plain(src, data = makeValues()) {
	return new Function("self", `return (${src});`)({ data });
}

/**
 * What a read gives on a twin the write was made on first, and the twin's state then.
 * @param {string} write - The write.
 * @param {string} read - The read.
 * @returns {{read: *, state: object}} The answers.
 */
function plainAfter(write, read) {
	const data = makeValues();
	plain(write, data);
	// A member set on a function node is kept on the node, outside any run too: the module's own function is left as made.
	const state = stateOf(data);
	state.fnExtra = makeValues().fn.extra;
	return { read: plain(read, data), state };
}

/**
 * Run `src` as the host's code with `api` in scope.
 * @param {object} api - The api.
 * @param {string} src - The expression.
 * @returns {*} Its value.
 */
function asHost(api, src) {
	return new Function("self", `return (${src});`)(api);
}

describe.each(CONFIGS)(
	"the host's writes through api in a run with a tree of its own ($mode, $runtime, $label)",
	({ mode, runtime, options }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the fixture.
		 * @param {boolean} [warm=true] - Whether to load the `data` module first.
		 * @returns {Promise<object>} The api.
		 */
		async function load(warm = true) {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
			if (warm) await api.writer.warm();
			return api;
		}

		/**
		 * Run `fn` in a run that first mounts a module, so it has a tree of its own.
		 * @param {function(): *} fn - The host code to run there.
		 * @returns {Promise<*>} What it returned.
		 */
		function inOwnTree(fn) {
			return api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return fn();
			});
		}

		describe.each(Object.entries(WRITES))("%s", (name, [write, read]) => {
			it("reads back as plain JS in the run, and the instance holds it after the run", async () => {
				await load();
				const seen = await inOwnTree(() => asHost(api, write));
				expect(seen).toEqual(plain(write));
				const after = plainAfter(write, read);
				expect(asHost(api, read)).toEqual(after.read);
				expect(await api.writer.read(name)).toEqual(after.read);
				expect(await api.data.raw()).toEqual(after.state);
			});

			it("reaches the instance through a node the host held before the run, and reads back as plain JS in the run", async () => {
				await load();
				const data = api.data;
				const seen = await inOwnTree(() => asHost({ data }, write));
				expect(seen).toEqual(plain(write));
				const after = plainAfter(write, read);
				expect(await api.writer.read(name)).toEqual(after.read);
				expect(await api.data.raw()).toEqual(after.state);
			});
		});

		describe("members of the root", () => {
			it("a member the host sets on api is the instance's", async () => {
				await load();
				const seen = await inOwnTree(() => {
					api.hostMember = 1;
					return [api.hostMember, "hostMember" in api, Object.keys(api).includes("hostMember")];
				});
				expect(seen).toEqual([1, true, true]);
				expect(api.hostMember).toBe(1);
				expect(Object.keys(api)).toContain("hostMember");
			});

			it("a member the host defines on api is the instance's", async () => {
				await load();
				const seen = await inOwnTree(() => {
					const defined = Reflect.defineProperty(api, "hostDefined", { value: 2, writable: true, enumerable: true, configurable: true });
					return [defined, api.hostDefined];
				});
				expect(seen).toEqual([true, 2]);
				expect(api.hostDefined).toBe(2);
			});

			it("a member the host deletes from api is gone from the instance", async () => {
				await load();
				api.hostOld = 1;
				const seen = await inOwnTree(() => [Reflect.deleteProperty(api, "hostOld"), "hostOld" in api]);
				expect(seen).toEqual([true, false]);
				expect("hostOld" in api).toBe(false);
			});

			it("an object the host assigns to api is the instance's, deep writes into it included", async () => {
				await load();
				await inOwnTree(() => {
					api.hostTree = { a: { b: 1 } };
					api.hostTree.a.b = 2;
				});
				expect(api.hostTree.a.b).toBe(2);
			});
		});

		describe("reads and calls through api in the run", () => {
			it("read the run's tree, what module code wrote through self in the run included", async () => {
				await load();
				const seen = await inOwnTree(async () => {
					const mine = await api.writer.setN(5);
					return [mine, api.data.cfg.n, (await api.writer.both())[0]];
				});
				expect(seen).toEqual([5, 5, 5]);
				expect(api.data.cfg.n).toBe(1);
				expect((await api.writer.both())[0]).toBe(1);
			});

			it("module code reads the host's write through self in the run", async () => {
				await load();
				const seen = await inOwnTree(async () => {
					api.data.cfg.nested.a = 4;
					return api.writer.both();
				});
				expect(seen).toEqual([1, 4]);
				expect(await api.writer.both()).toEqual([1, 4]);
			});

			it("reach a module the run mounted, and the instance never has it", async () => {
				await load();
				const seen = await inOwnTree(async () => [typeof api.extra, await api.extra.hello(), "extra" in api]);
				expect(seen).toEqual(["object", "extra", true]);
				expect("extra" in api).toBe(false);
			});

			it("see a removal made in the run, and the instance keeps the module", async () => {
				await load();
				const seen = await inOwnTree(async () => {
					await api.slothlet.api.remove("data");
					return typeof api.data;
				});
				expect(seen).toBe("undefined");
				expect(await api.data.raw()).toEqual(stateOf(makeValues()));
			});

			it("a member the host sets on a module the run mounted stays with the run's module", async () => {
				await load();
				const seen = await inOwnTree(() => {
					api.extra.flag = 1;
					return api.extra.flag;
				});
				expect(seen).toBe(1);
				expect("extra" in api).toBe(false);
			});

			it("read a write the instance holds from before the run", async () => {
				await load();
				api.data.cfg.n = 3;
				const seen = await inOwnTree(() => api.data.cfg.n);
				expect(seen).toBe(3);
			});
		});

		describe("module code and the run's view stay isolated", () => {
			it("module code's writes through self stay in the run", async () => {
				await load();
				const seen = await inOwnTree(async () => {
					const mine = await api.writer.poke();
					api.hostMember = 1;
					return mine;
				});
				expect(seen).toEqual([5, 6, false, "run"]);
				expect(api.hostMember).toBe(1);
				expect(await api.writer.state()).toEqual([1, 1, true, "e"]);
				expect(await api.data.raw()).toEqual(stateOf(makeValues()));
			});

			it("the run's view's writes stay in the run, while the host's through api reach the instance", async () => {
				await load();
				const seen = await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					view.data.cfg.n = 6;
					view.viewMember = 1;
					api.data.cfg.nested.a = 7;
					return [view.data.cfg.n, "viewMember" in view, api.data.cfg.n, api.data.cfg.nested.a];
				});
				expect(seen).toEqual([6, true, 6, 7]);
				expect("viewMember" in api).toBe(false);
				expect(api.data.cfg.n).toBe(1);
				expect(api.data.cfg.nested.a).toBe(7);
			});

			it("a later run starts from the instance, the host's writes included", async () => {
				await load();
				await inOwnTree(async () => {
					await api.writer.setN(5);
					api.data.cfg.nested.a = 2;
				});
				const later = await api.slothlet.context.run({}, () => api.writer.both());
				expect(later).toEqual([1, 2]);
			});
		});

		(mode === "lazy" ? describe : describe.skip).each(Object.entries(COLD_WRITES))(
			"%s on a lazy node nothing has loaded",
			(name, [write, read]) => {
				it("reaches the instance", async () => {
					await load(false);
					const after = plainAfter(write, read);
					const seen = await inOwnTree(async () => {
						asHost(api, write);
						return api.writer.read(name);
					});
					expect(seen).toEqual(after.read);
					expect(await api.writer.read(name)).toEqual(after.read);
					expect(await api.data.raw()).toEqual(after.state);
				});
			}
		);
	}
);
