/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-events.test.vitest.mjs
 *	@Date: 2026-12-19T10:52:47-08:00 (1797706367)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:27:42-08:00 (1797712062)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member written on the api root at runtime is announced as one a load places (#1717, D2, D3):
 * `impl:created` with `source: "runtime"` for a member that was not there, `impl:changed` for one replaced, and
 * `impl:removed` for one deleted, by every route the host and module code take (assignment, `Object.defineProperty`,
 * `Reflect.set`, `Reflect.defineProperty`, `Object.assign`, `Object.defineProperties`, `delete`,
 * `Reflect.deleteProperty`, a module's `self`). A write into a member's own objects, a refused write, a delete of a key
 * that is not there and a framework-prefixed name announce nothing. Eager and lazy, async and live, permissions off
 * and on.
 *
 * Fixture: `api_tests/api_test_root_placement` (`base/act.mjs` changes the root through `self`; `other/box.mjs` is a
 * second module's data).
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

/** The host's routes, each making one change on `target` (the api, or a plain object for the twin). */
const HOST_SET = {
	assign: (target, key, value) => {
		target[key] = value;
	},
	define: (target, key, value) => {
		Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true });
	},
	reflectSet: (target, key, value) => Reflect.set(target, key, value),
	reflectDefine: (target, key, value) =>
		Reflect.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true }),
	assignMany: (target, key, value) => Object.assign(target, { [key]: value }),
	defineMany: (target, key, value) =>
		Object.defineProperties(target, { [key]: { value, writable: true, enumerable: true, configurable: true } })
};
const HOST_DELETE = {
	delete: (target, key) => delete target[key],
	reflectDelete: (target, key) => Reflect.deleteProperty(target, key)
};
const MODULE_SET = ["assign", "define", "reflectSet", "reflectDefine", "assignMany", "defineMany"];
const MODULE_DELETE = ["delete", "reflectDelete"];

describe.each(MATRIX)(
	"root members written at runtime are announced — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;
		let events;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the fixture, mount `other`, and record every `impl:*` event from then on.
		 * @param {object} [extra] - Permission rules.
		 * @returns {Promise<object>} The api.
		 */
		async function load(extra = {}) {
			const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
			if (permissions === "on") config.permissions = { mode: "on", policy: "allow", ...extra };
			api = await slothlet(config);
			await api.slothlet.api.add("other", path.join(FIXTURE, "other"));
			events = [];
			for (const event of ["impl:created", "impl:changed", "impl:removed"])
				api.slothlet.lifecycle.on(event, (data) => events.push({ event, path: data.path, source: data.source }));
			return api;
		}

		const runtimeEvent = (event, key) => ({ event, path: [key], source: "runtime" });

		it.each(Object.keys(HOST_SET))(
			"the host's %s fires impl:created for a new member and impl:changed for a replacement",
			async (route) => {
				await load();
				HOST_SET[route](api, "fresh", { v: 1 });
				HOST_SET[route](api, "fresh", 2);
				expect(events).toEqual([runtimeEvent("impl:created", "fresh"), runtimeEvent("impl:changed", "fresh")]);
			}
		);

		it.each(Object.keys(HOST_DELETE))(
			"the host's %s fires impl:removed for a member it deletes, and nothing for a key not there",
			async (route) => {
				await load();
				api.gone = 1;
				events.length = 0;
				expect(HOST_DELETE[route](api, "gone")).toBe(true);
				expect(HOST_DELETE[route](api, "never")).toBe(true);
				expect(events).toEqual([runtimeEvent("impl:removed", "gone")]);
			}
		);

		it.each(MODULE_SET)("a module's self %s fires impl:created for a new member and impl:changed for a replacement", async (route) => {
			await load();
			expect(api.act.change(route, "made", { v: 1 })).toBe("done");
			expect(api.act.change(route, "made", 2)).toBe("done");
			expect(events).toEqual([runtimeEvent("impl:created", "made"), runtimeEvent("impl:changed", "made")]);
		});

		it.each(MODULE_DELETE)("a module's self %s fires impl:removed", async (route) => {
			await load();
			expect(api.act.change("assign", "mine", 1)).toBe("done");
			events.length = 0;
			expect(api.act.change(route, "mine")).toBe("done");
			expect(events).toEqual([runtimeEvent("impl:removed", "mine")]);
		});

		it("names the writing module for a member module code creates", async () => {
			await load();
			const modules = [];
			api.slothlet.lifecycle.on("impl:created", (data) => modules.push(data.module));
			api.act.change("define", "moduleMade", 1);
			expect(modules).toEqual([expect.any(String)]);
		});

		// D4 (ruled; carried by #1690): the host's member is the root module's.
		it.fails("names the root module for a member the host creates, the module base code runs as (D4, lands with #1690)", async () => {
			await load();
			const modules = [];
			api.slothlet.lifecycle.on("impl:created", (data) => modules.push(data.module));
			api.hostMade = 1;
			api.act.change("define", "moduleMade", 1);
			expect(modules).toHaveLength(2);
			expect(modules[0]).toBe(modules[1]);
		});

		it("announces nothing for a write into a member's own objects, a framework-prefixed name, or the root's own changes", async () => {
			await load();
			api.other.box.config.port = 81;
			api.other.box.added = 1;
			api.____slothletInternal = 1;
			Object.setPrototypeOf(api, Object.getPrototypeOf(api));
			expect(api.other.box.config.port).toBe(81);
			expect(events).toEqual([]);
		});

		it.runIf(permissions === "on")("announces nothing for a write the rules refuse, and changes nothing", async () => {
			await load({ rules: [{ caller: "act.**", target: "blocked:write", effect: "deny" }] });
			api.blocked = 1;
			events.length = 0;
			for (const route of [...MODULE_SET, ...MODULE_DELETE])
				expect([route, api.act.change(route, "blocked", 2)]).toEqual([route, "PERMISSION_DENIED"]);
			expect(api.blocked).toBe(1);
			expect(events).toEqual([]);
		});

		it("a change the language refuses announces nothing: a read-only member, a closed root", async () => {
			await load();
			Object.defineProperty(api, "fixed", { value: 1, writable: false, enumerable: true, configurable: true });
			events.length = 0;
			expect(Reflect.set(api, "fixed", 2)).toBe(false);
			Object.preventExtensions(api);
			expect(Reflect.set(api, "late", 1)).toBe(false);
			expect(events).toEqual([]);
		});

		// Q1 (ruled): a write that stays inside a full-isolation run changes the run's own record, not the instance's tree, and
		// fires nothing on the instance's subscribers.
		it.each([...MODULE_SET, ...MODULE_DELETE])("a module's self %s inside a full-isolation run fires nothing", async (route) => {
			await load();
			api.inRun = 1;
			events.length = 0;
			const answer = await api.slothlet.context.run({}, () => api.act.change(route, "inRun", { v: 2 }));
			expect(answer).toBe("done");
			expect(await api.slothlet.context.run({}, () => api.act.change(route, "newInRun", 3))).toBe("done");
			expect(api.inRun).toBe(1);
			expect(events).toEqual([]);
		});

		it.each(["seal", "freeze", "preventExtensions"])("Object.%s on the api root fires nothing", async (close) => {
			await load();
			api.data = { v: 1 };
			api.count = 1;
			events.length = 0;
			Object[close](api);
			expect(api.data.v).toBe(1);
			expect(events).toEqual([]);
		});

		it("a definition that only changes a member's attributes fires nothing", async () => {
			await load();
			api.data = { v: 1 };
			events.length = 0;
			expect(Reflect.defineProperty(api, "data", { enumerable: false })).toBe(true);
			expect(Reflect.defineProperty(api, "data", { writable: false })).toBe(true);
			expect(api.data.v).toBe(1);
			expect(events).toEqual([]);
		});

		it.each(["assign", "reflectSet", "assignMany"])(
			"the host's %s through an accessor member runs its setter and fires nothing",
			async (route) => {
				await load();
				const seen = [];
				Object.defineProperty(api, "acc", {
					get: () => seen.length,
					set: (value) => {
						seen.push(value);
					},
					enumerable: true,
					configurable: true
				});
				events.length = 0;
				HOST_SET[route](api, "acc", 7);
				expect(seen).toHaveLength(1);
				expect(api.acc).toBe(1);
				expect(events).toEqual([]);
			}
		);

		it("a module's self assignment through an accessor member fires nothing", async () => {
			await load();
			const seen = [];
			Object.defineProperty(api, "acc", {
				get: () => seen.length,
				set: (value) => {
					seen.push(value);
				},
				enumerable: true,
				configurable: true
			});
			events.length = 0;
			expect(api.act.change("assign", "acc", 7)).toBe("done");
			expect(seen).toHaveLength(1);
			expect(events).toEqual([]);
		});

		/**
		 * Record every `impl:*` event's `impl` from now on.
		 * @returns {Array<{event: string, impl: *}>} The record.
		 */
		function recordImpl() {
			const seen = [];
			for (const event of ["impl:created", "impl:changed", "impl:removed"])
				api.slothlet.lifecycle.on(event, (data) => seen.push({ event, impl: data.impl }));
			return seen;
		}

		it("an accessor definition reports its getter as impl, and never calls it", async () => {
			await load();
			let calls = 0;
			const get = () => ++calls;
			const set = () => {};
			const seen = recordImpl();
			Object.defineProperty(api, "acc", { get, set, enumerable: true, configurable: true });
			Object.defineProperty(api, "acc", { get, enumerable: true, configurable: true });
			delete api.acc;
			expect(calls).toBe(0);
			expect(seen).toEqual([
				{ event: "impl:created", impl: get },
				{ event: "impl:changed", impl: get },
				{ event: "impl:removed", impl: get }
			]);
		});

		it("a setter-only accessor definition reports its setter as impl", async () => {
			await load();
			const set = () => {};
			const seen = recordImpl();
			Reflect.defineProperty(api, "acc", { set, enumerable: true, configurable: true });
			expect(seen).toEqual([{ event: "impl:created", impl: set }]);
		});

		it("__defineGetter__ and __defineSetter__ report the accessor function as impl", async () => {
			await load();
			let calls = 0;
			const get = () => ++calls;
			const set = () => {};
			const seen = recordImpl();
			Object.prototype.__defineGetter__.call(api, "byGetter", get);
			Object.prototype.__defineSetter__.call(api, "bySetter", set);
			expect(calls).toBe(0);
			expect(seen).toEqual([
				{ event: "impl:created", impl: get },
				{ event: "impl:created", impl: set }
			]);
		});

		it("a module's self accessor definition reports a function as impl", async () => {
			await load();
			const seen = recordImpl();
			expect(api.act.defineAccessor("acc", true)).toBe("done");
			expect(seen).toEqual([{ event: "impl:created", impl: expect.any(Function) }]);
		});

		// Seam M (#1720): what a delete of an add mount does is open; until it is decided, deleting the mount's key announces
		// nothing, so the subscribers that act on impl:removed leave the still-registered module's records alone.
		it("deleting an add mount's key, or a key holding one, fires no impl:removed", async () => {
			await load();
			await api.slothlet.api.add("deep.mount", path.join(FIXTURE, "other2"));
			events.length = 0;
			expect(delete api.other).toBe(true);
			expect(delete api.deep).toBe(true);
			expect(events).toEqual([]);
		});
	}
);
