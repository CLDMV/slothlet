/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-events.test.vitest.mjs
 *	@Date: 2026-12-19T10:52:47-08:00 (1797706367)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T09:08:40-08:00 (1798045720)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member written on the api root at runtime is announced as one a load places (#1717):
 * `impl:created` with `source: "runtime"` for a member that was not there and `impl:changed` for one replaced, by every
 * route the host and module code take (assignment, `Object.defineProperty`, `Reflect.set`, `Reflect.defineProperty`,
 * `Object.assign`, `Object.defineProperties`, a module's `self`). A write into a member's own objects, a refused write
 * and a framework-prefixed name announce nothing. Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_root_placement` (`base/act.mjs` changes the root through `self`; `other/box.mjs` is a
 * second module's data).
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");
/** A file that waits, as it loads, on the gate a row sets under `HOLD`. */
const GATED = path.resolve("api_tests/api_test_1410_reload_root_change/m.mjs");
const HOLD = Symbol.for("slothlet.test.reload-root-change.hold");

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
const MODULE_SET = ["assign", "define", "reflectSet", "reflectDefine", "assignMany", "defineMany"];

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
			const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true, api: { mutations: { freeze: true } } };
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

		it.each(MODULE_SET)("a module's self %s fires impl:created for a new member and impl:changed for a replacement", async (route) => {
			await load();
			expect(api.act.change(route, "made", { v: 1 })).toBe("done");
			expect(api.act.change(route, "made", 2)).toBe("done");
			expect(events).toEqual([runtimeEvent("impl:created", "made"), runtimeEvent("impl:changed", "made")]);
		});

		it("names the writing module for a member module code creates", async () => {
			await load();
			const modules = [];
			api.slothlet.lifecycle.on("impl:created", (data) => modules.push(data.module));
			api.act.change("define", "moduleMade", 1);
			expect(modules).toEqual([expect.any(String)]);
		});

		// A member the host writes at the api root is the root module's (#1717).
		it("names the root module for a member the host creates, the module base code runs as (#1717)", async () => {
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
			for (const route of MODULE_SET) expect([route, api.act.change(route, "blocked", 2)]).toEqual([route, "PERMISSION_DENIED"]);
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

		// A write that stays inside a full-isolation run changes the run's own record, not the instance's tree, and
		// fires nothing on the instance's subscribers.
		it.each(MODULE_SET)("a module's self %s inside a full-isolation run fires nothing", async (route) => {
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
			expect(calls).toBe(0);
			expect(seen).toEqual([
				{ event: "impl:created", impl: get },
				{ event: "impl:changed", impl: get }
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

		// An add or a reload of one module still building doesn't silence a module's own write at the top of the api.
		it.each([
			["an add", () => api.slothlet.api.add("late", GATED)],
			["a path reload", () => api.slothlet.api.reload("gated")],
			["a module id reload", () => api.slothlet.api.reload("gated-id")],
			[`a "." reload`, () => api.slothlet.api.reload(".")]
		])("a module's write while %s builds is announced", async (_, change) => {
			await load();
			await api.slothlet.api.add("gated", GATED, { id: "gated-id" });
			await api.gated.value();
			expect(api.act.read("act")).toBeTruthy();
			let entered;
			let release;
			const building = new Promise((resolve) => (entered = resolve));
			globalThis[HOLD] = { entered, promise: new Promise((resolve) => (release = resolve)) };
			try {
				const changing = change();
				// A build that never reaches the gate (a "." reload loads the base folder only) ends on its own.
				const held = await Promise.race([building.then(() => true), changing.then(() => false)]);
				events.length = 0;
				expect(api.act.change("assign", "fresh", { v: 1 })).toBe("done");
				if (held) expect(events).toEqual([runtimeEvent("impl:created", "fresh")]);
				release();
				await changing;
			} finally {
				release();
				delete globalThis[HOLD];
			}
			expect(events.filter((event) => event.path[0] === "fresh")).toEqual([runtimeEvent("impl:created", "fresh")]);
		});

		// A write over an accessor runs its setter: what the setter's module defines there is that module's change, not the
		// change of the module whose write ran it. With permissions on the write is refused: the member is another module's.
		it.runIf(permissions === "off")("a member redefined by the setter a module's write runs names the setter's module", async () => {
			await load();
			await api.slothlet.api.add("second", path.join(FIXTURE, "base", "act.mjs"), { id: "second" });
			await api.second.read("act");
			await api.act.read("act");
			Object.defineProperty(api, "acc", {
				get: () => 1,
				set: () => {
					api.act.change("define", "acc", 5);
				},
				configurable: true,
				enumerable: true
			});
			const owner = [];
			api.slothlet.lifecycle.on("impl:created", (data) => data.path[0] === "own" && owner.push(data.module));
			api.act.change("assign", "own", 1);
			const modules = [];
			api.slothlet.lifecycle.on("impl:changed", (data) => data.path[0] === "acc" && modules.push(data.module));
			expect(api.second.change("assign", "acc", 1)).toBe("done");
			expect(api.acc).toBe(5);
			expect(owner).toHaveLength(1);
			expect(modules).toEqual(owner);
		});
	}
);
