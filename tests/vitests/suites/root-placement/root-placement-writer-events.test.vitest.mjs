/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-writer-events.test.vitest.mjs
 *	@Date: 2026-12-19T17:36:17-08:00 (1797730577)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:46:35-08:00 (1797785195)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which module the runtime `impl:*` events of an api root member name: the writer of the value (#1717).
 * @description
 * A member of the api root changed at runtime is announced once, by the runtime event, naming the module that wrote
 * the value the event is about (`null` for the host):
 * - a node module code puts back at its top-level path is announced once: as a change of what the path holds where
 *   another value stood, and as a creation where a delete left nothing, as the host's put-back is, at a name a plain
 *   object inherits (`toString`) as at any other; a node written over
 *   itself announces nothing, by the host as by module code;
 * - a member created at a key an add placed after a delete emptied it names its writer, not the add's module;
 * - a delete names the module that wrote the value it removes, on a key an add placed and on any other key alike, and
 *   still does after a full reload kept the value, whichever events are subscribed;
 * - a value written over itself (the same node, or a primitive by `Object.is`) announces nothing and records no new
 *   writer; `-0` over `+0` is a change;
 * - a path or module-id reload that puts a module's value back at a member drops the record of who wrote over it, and
 *   a remove of the module that wrote a member drops the record naming it; a write still standing (the host's or any
 *   module's) keeps its writer and the writer's ownership entry through a reload that rebuilds only another module's
 *   part of the member, a change made to the written node while that reload runs included, and two path reloads made at
 *   once each drop the record at their own member; a reload that puts its module's members into the node the write
 *   stored, or into a node that node holds, takes the write away, as an add at the root that merges into it does, and
 *   the ownership entry the write added goes with it;
 * - a write made while a module-id reload and a full reload run at once, either started during the other, stands after
 *   both, with the entries at the member, and the delete names its writer;
 * - a full reload, one that keeps the instance id included, keeps a write still standing with its writer and the
 *   ownership entry the write added (a member module code created, and module code's write over one the host created,
 *   included); an add made while it runs that merges into the node the write stored takes the write and its entry away;
 * - a write made at a key an add at the root placed, while the add has yet to return, stands with its writer and its
 *   entry, and the delete names its writer: a write made at the key while the add places it, into whose node the add
 *   then merges, included, and a write made while the add merges into the node or the built-in object already there;
 * - a change made while a path or module-id reload runs, by the host or by module code, stands after the reload, and the
 *   delete names the writer of the later value: a write and a delete of the very member the reload rebuilds included;
 * - an assignment that only runs an accessor's setter keeps the accessor's writer.
 * Eager and lazy, async and live, permissions off and on. The answers each change gives match a plain object's.
 *
 * Fixtures: `api_tests/api_test_put_back` (`r/act.mjs` sets, keeps, puts back and deletes `self.w`),
 * `api_tests/api_test_put_back_keys` (the same at any path), and
 * `api_tests/api_test_root_placement` (`base/`, also added as module `m2`, `other/`, and `nest/`, whose `seed/sub/a.mjs`
 * places `seed.sub.a`). `base/seed.mjs` waits at its top level on a gate the suite holds, so a reload of `base` is under
 * way until the suite opens it, and `held/seed/part.mjs` waits on it too, so a lazy add of `held` is held while it
 * merges into the node at `seed`. An add is held while it places `seed` by a primitive the host left there: the add
 * reports it through `impl:error` and waits for its subscribers, one of which waits on a gate the suite holds.
 *
 * @module tests/vitests/suites/root-placement/root-placement-writer-events
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const PUT_BACK = path.resolve("api_tests/api_test_put_back");
const PUT_BACK_KEYS = path.resolve("api_tests/api_test_put_back_keys");

/** Key names a plain object inherits from `Object.prototype`, at which a put-back after a delete still creates the member. */
const INHERITED_KEYS = ["toString", "valueOf", "hasOwnProperty", "isPrototypeOf"];
const FIXTURE = path.resolve("api_tests/api_test_root_placement");
const NEST = path.join(FIXTURE, "nest");

/** The gate `base/seed.mjs` waits on at its top level while it is set (see startReload). */
const GATE = Symbol.for("slothlet.test.rootPlacementGate");

/** The subscriber sets the rows a delete's announcement depends on run with. */
const HEARD = [
	["impl:removed alone", ["impl:removed"]],
	["impl:removed and impl:changed", ["impl:removed", "impl:changed"]],
	["every impl:* event", ["impl:created", "impl:changed", "impl:removed"]]
];

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

/** Each way an add puts a key on the root a delete can empty: the add, and the key it placed. */
const LAYOUTS = {
	"an add at the root of a folder": { add: (api) => api.slothlet.api.add("", path.join(FIXTURE, "other")), key: "tools" },
	"a plain add": { add: (api) => api.slothlet.api.add("plug", path.join(FIXTURE, "other")), key: "plug" },
	"a versioned add": {
		add: (api) => api.slothlet.api.add("authv", path.join(FIXTURE, "other"), { version: { tag: "v1" } }),
		key: "v1"
	}
};

describe.each(MATRIX)(
	"runtime root events name the writer — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		/** Opens the gate a row set, when a row stopped before opening it. */
		let openGate = null;

		afterEach(async () => {
			openGate?.();
			openGate = null;
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load a base and record `impl:*` events from then on.
		 * @param {string} base - The base folder.
		 * @param {Array<string>} [heard] - The events subscribed to, every `impl:*` event by default.
		 * @returns {Promise<Array<string>>} The record, one `event:path:module:source` line per event.
		 */
		async function load(base, heard) {
			const config = { base, mode, runtime, silent: true };
			// Module `m2` (see addSecond) writes outside its own subtree only where a rule grants it.
			if (permissions === "on")
				config.permissions = {
					mode: "on",
					policy: "allow",
					rules: ["x", "y", "z", "seed", "tools", "acc", "act"].map((key) => ({ caller: "m2.**", target: `${key}:write`, effect: "allow" }))
				};
			api = await slothlet(config);
			return record(heard);
		}

		/**
		 * The modules recorded at a root member, in order.
		 * @param {string} key - The member's key.
		 * @returns {Array<string>} Their ids.
		 */
		const history = (key) =>
			resolveWrapper(api.act ?? api.m2.act)
				.____slothlet.handlers.ownership.getPathHistory(key)
				.map((entry) => entry.moduleID);

		/**
		 * Record `impl:*` events from now on.
		 * @param {Array<string>} [heard] - The events subscribed to, every `impl:*` event by default.
		 * @returns {Array<string>} The record, one `event:path:module:source` line per event.
		 */
		function record(heard = ["impl:created", "impl:changed", "impl:removed"]) {
			const events = [];
			for (const event of heard)
				api.slothlet.lifecycle.on(event, (data) => {
					events.push(`${event.slice(5)}:${data.path.join(".")}:${data.module}:${data.source}`);
				});
			return events;
		}

		/**
		 * Whether an add of a module has recorded itself in the instance's add history.
		 * @param {string} id - The module id.
		 * @returns {boolean} Whether it has.
		 */
		const recorded = (id) =>
			resolveWrapper(api.act ?? api.m2.act)
				.____slothlet.handlers.apiManager._historyState()
				.addHistory.some((entry) => entry.moduleID === id);

		/**
		 * The module a node of the base load runs as.
		 * @param {*} node - A node of the base load.
		 * @returns {string} Its module id.
		 */
		const moduleOf = (node) => resolveWrapper(node).____slothletInternal.moduleID;

		/**
		 * Add the base folder again as module `m2`, whose `act.change` writes the api root as `m2`.
		 * @returns {Promise<void>}
		 */
		const addSecond = () => api.slothlet.api.add("m2", path.join(FIXTURE, "base"), { id: "m2" });

		/**
		 * Start a reload and hold it under way: `base/seed.mjs`, which the reload loads again, waits at its top level until
		 * the gate opens, so the reload is in flight from the moment the file is reached until `release` is called. A reload
		 * that ends before it reaches the file fails the row.
		 * @param {string|null} target - The path or module id reloaded, or null for a full reload.
		 * @returns {Promise<{release: function(): Promise<void>}>} Opens the gate and waits for the reload to end.
		 */
		async function startReload(target) {
			let enter;
			let open;
			const entered = new Promise((resolve) => (enter = resolve));
			const opened = new Promise((resolve) => (open = resolve));
			globalThis[GATE] = { enter, opened };
			openGate = () => {
				delete globalThis[GATE];
				open();
			};
			const done = target === null ? api.slothlet.reload() : api.slothlet.api.reload(target);
			const reached = await Promise.race([
				entered.then(() => true),
				done.then(
					() => false,
					() => false
				)
			]);
			if (!reached) throw new Error(`the reload of ${target ?? "the whole api"} ended before it reached the gate in base/seed.mjs`);
			return {
				release: async () => {
					openGate();
					openGate = null;
					await done;
				}
			};
		}

		describe("a node put back at its top-level path", () => {
			it("module code's put-back over another value is one impl:changed, from the runtime, naming the module", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				await api.r.act.keep();
				await api.r.act.set({ t: 2 });
				events.length = 0;
				await api.r.act.restore();
				expect(api.w.t).toBe(1);
				expect(events).toEqual([`changed:w:${module}:runtime`]);
			});

			it("module code's put-back after a delete is one impl:created, from the runtime, naming the module", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				await api.r.act.keep();
				await api.r.act.remove();
				expect(events.at(-1)).toBe(`removed:w:${module}:runtime`);
				events.length = 0;
				await api.r.act.restore();
				expect(api.w.t).toBe(1);
				expect(events).toEqual([`created:w:${module}:runtime`]);
			});

			/**
			 * Record the framework's own `impl:created` and `impl:changed` reports at `w` from now on.
			 * @returns {Array<string>} The record, one `event:path:module` line per report.
			 */
			function recordInternal() {
				const seen = [];
				for (const event of ["impl:created", "impl:changed"])
					resolveWrapper(api.r.act).____slothlet.handlers.lifecycle.subscribeInternal(event, (data) => {
						if (data.apiPath === "w") seen.push(`${event.slice(5)}:${data.apiPath}:${data.moduleID}`);
					});
				return seen;
			}

			it("module code's put-back after a delete is reported to the framework's records as a creation, and keeps the module's entry", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				await api.r.act.keep();
				await api.r.act.remove();
				const internal = recordInternal();
				events.length = 0;
				await api.r.act.restore();
				expect(api.w.t).toBe(1);
				expect(events).toEqual([`created:w:${module}:runtime`]);
				expect(internal).toEqual([`created:w:${module}`]);
				const entries = resolveWrapper(api.r.act)
					.____slothlet.handlers.ownership.getPathHistory("w")
					.map((entry) => entry.moduleID);
				expect(entries).toContain(module);
			});

			it("module code's write of a different object after a delete is one impl:created", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				await api.r.act.remove();
				events.length = 0;
				await api.r.act.set({ t: 3 });
				expect(api.w.t).toBe(3);
				expect(events).toEqual([`created:w:${module}:runtime`]);
			});

			it("module code's put-back after a delete and a write of another value is one impl:changed, reported to the framework's records", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				await api.r.act.keep();
				await api.r.act.remove();
				await api.r.act.set(4);
				const internal = recordInternal();
				events.length = 0;
				await api.r.act.restore();
				expect(api.w.t).toBe(1);
				expect(events).toEqual([`changed:w:${module}:runtime`]);
				expect(internal).toEqual([`changed:w:${module}`]);
			});

			it("the host's put-back after a delete and a write of another value is one impl:changed naming no module", async () => {
				const events = await load(PUT_BACK);
				await api.r.act.set({ t: 1 });
				const kept = api.w;
				expect(delete api.w).toBe(true);
				api.w = 4;
				events.length = 0;
				api.w = kept;
				expect(api.w.t).toBe(1);
				expect(events).toEqual(["changed:w:null:runtime"]);
			});

			it("module code's node written over itself announces nothing", async () => {
				const events = await load(PUT_BACK);
				await api.r.act.set({ t: 1 });
				await api.r.act.keep();
				events.length = 0;
				await api.r.act.restore();
				expect(api.w.t).toBe(1);
				expect(events).toEqual([]);
			});

			it("the host's node written over itself announces nothing", async () => {
				const events = await load(PUT_BACK);
				await api.r.act.set({ t: 1 });
				events.length = 0;
				const twin = { w: { t: 1 } };
				const twinHeld = twin.w;
				twin.w = twinHeld;
				const held = api.w;
				api.w = held;
				expect(api.w).toBe(held);
				expect(api.w.t).toBe(twin.w.t);
				expect(events).toEqual([]);
			});

			it("the host's put-back after a delete is one impl:created naming no module", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				const kept = api.w;
				events.length = 0;
				expect(delete api.w).toBe(true);
				api.w = kept;
				expect(api.w.t).toBe(1);
				expect(events).toEqual([`removed:w:${module}:runtime`, "created:w:null:runtime"]);
			});
		});

		describe.each(INHERITED_KEYS.flatMap((key) => HEARD.map(([name, heard]) => [key, name, heard])))(
			"a node put back at the top-level path %s, a name a plain object inherits, with %s subscribed",
			(key, _name, heard) => {
				/**
				 * The announcements a subscriber to `heard` receives of those made.
				 * @param {Array<string>} made - The announcements made, one `event:path:module:source` line each.
				 * @returns {Array<string>} Those heard.
				 */
				const heardOf = (made) => made.filter((line) => heard.includes(`impl:${line.slice(0, line.indexOf(":"))}`));

				/**
				 * Record the framework's own `impl:created` and `impl:changed` reports at a path from now on.
				 * @param {string} [at] - The dotted api path, the key itself by default.
				 * @returns {Array<string>} The record, one `event:path:module` line per report.
				 */
				function recordInternal(at = key) {
					const seen = [];
					for (const event of ["impl:created", "impl:changed"])
						resolveWrapper(api.r.act).____slothlet.handlers.lifecycle.subscribeInternal(event, (data) => {
							if (data.apiPath === at) seen.push(`${event.slice(5)}:${data.apiPath}:${data.moduleID}`);
						});
					return seen;
				}

				it("module code's put-back after a delete is a creation to subscribers and to the framework's records, and keeps the module's entry", async () => {
					// A plain object answers the same: the key is its own again once put back.
					const twin = {};
					twin[key] = { t: 1 };
					const twinKept = twin[key];
					delete twin[key];
					const twinOwnAfterDelete = Object.hasOwn(twin, key);
					twin[key] = twinKept;
					const events = await load(PUT_BACK_KEYS, heard);
					const module = moduleOf(api.r.act);
					await api.r.act.set(key, { t: 1 });
					await api.r.act.keep(key);
					await api.r.act.remove(key);
					expect(Object.hasOwn(api, key)).toBe(twinOwnAfterDelete);
					const internal = recordInternal();
					events.length = 0;
					await api.r.act.restore(key);
					expect(api[key].t).toBe(twin[key].t);
					expect(Object.hasOwn(api, key)).toBe(Object.hasOwn(twin, key));
					expect(events).toEqual(heardOf([`created:${key}:${module}:runtime`]));
					expect(internal).toEqual([`created:${key}:${module}`]);
					const entries = resolveWrapper(api.r.act)
						.____slothlet.handlers.ownership.getPathHistory(key)
						.map((entry) => entry.moduleID);
					expect(entries).toContain(module);
				});

				it("module code's put-back over another value is a change to subscribers and to the framework's records", async () => {
					const events = await load(PUT_BACK_KEYS, heard);
					const module = moduleOf(api.r.act);
					await api.r.act.set(key, { t: 1 });
					await api.r.act.keep(key);
					await api.r.act.set(key, { t: 2 });
					const internal = recordInternal();
					events.length = 0;
					await api.r.act.restore(key);
					expect(api[key].t).toBe(1);
					expect(events).toEqual(heardOf([`changed:${key}:${module}:runtime`]));
					expect(internal).toEqual([`changed:${key}:${module}`]);
				});

				it("module code's put-back after a delete below the top of the api is reported to the framework's records as at any other name", async () => {
					await load(PUT_BACK_KEYS, heard);
					const module = moduleOf(api.r.act);
					await api.r.act.set("box", {});
					const reports = {};
					for (const name of ["w", key]) {
						const at = `box.${name}`;
						await api.r.act.set(at, { t: 1 });
						await api.r.act.keep(at);
						await api.r.act.remove(at);
						expect(Object.hasOwn(api.box, name)).toBe(false);
						const internal = recordInternal(at);
						await api.r.act.restore(at);
						expect(Object.hasOwn(api.box, name)).toBe(true);
						reports[name] = internal.map((line) => line.replace(at, "<path>"));
					}
					expect(reports[key]).toEqual(reports.w);
					if (permissions === "off") expect(reports[key]).toEqual([`created:<path>:${module}`]);
				});

				it("module code's put-back over another value below the top of the api is a change to the framework's records", async () => {
					await load(PUT_BACK_KEYS, heard);
					const module = moduleOf(api.r.act);
					const at = `box.${key}`;
					await api.r.act.set("box", {});
					await api.r.act.set(at, { t: 1 });
					await api.r.act.keep(at);
					await api.r.act.set(at, { t: 2 });
					const internal = recordInternal(at);
					await api.r.act.restore(at);
					expect(api.box[key].t).toBe(1);
					expect(internal).toEqual([`changed:${at}:${module}`]);
				});
			}
		);

		describe.each(Object.entries(LAYOUTS))("a member created after %s's key was deleted", (_name, { add, key }) => {
			it("names no module when the host creates it", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				await add(api);
				expect(delete api[key]).toBe(true);
				events.length = 0;
				api[key] = { v: 2 };
				expect(api[key].v).toBe(2);
				expect(events).toEqual([`created:${key}:null:runtime`]);
			});

			it("names the base module when its code creates it", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				await add(api);
				expect(delete api[key]).toBe(true);
				events.length = 0;
				expect(api.act.change("assign", key, { v: 2 })).toBe("done");
				expect(api[key].v).toBe(2);
				expect(events).toEqual([`created:${key}:${moduleOf(api.act)}:runtime`]);
			});
		});

		describe.each(Object.entries(LAYOUTS))(
			"a primitive the base module wrote over %s's key, kept by a full reload",
			(_name, { add, key }) => {
				it("names the base module when deleted", async () => {
					await load(path.join(FIXTURE, "base"));
					await add(api);
					const module = moduleOf(api.act);
					expect(api.act.change("assign", key, 5)).toBe("done");
					await api.slothlet.reload();
					expect(api[key]).toBe(5);
					// The reload gives the instance new lifecycle handlers: the record is subscribed to them.
					const events = record();
					expect(delete api[key]).toBe(true);
					expect(key in api).toBe(false);
					expect(events).toEqual([`removed:${key}:${module}:runtime`]);
				});
			}
		);

		describe("a delete names the module that wrote the value it removes", () => {
			it("a member the host created and the base module overwrote names the base module when the module deletes it", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				const module = moduleOf(api.act);
				api.x = { v: 1 };
				expect(api.act.change("assign", "x", { v: 2 })).toBe("done");
				expect(api.act.change("delete", "x")).toBe("done");
				expect("x" in api).toBe(false);
				expect(events.at(-1)).toBe(`removed:x:${module}:runtime`);
			});

			it("a member the host created and the base module overwrote with a primitive names the base module when the host deletes it", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				const module = moduleOf(api.act);
				api.x = { v: 1 };
				expect(api.act.change("assign", "x", 5)).toBe("done");
				expect(delete api.x).toBe(true);
				expect(events.at(-1)).toBe(`removed:x:${module}:runtime`);
			});

			it("a member the base module created and the host overwrote names no module when deleted", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				expect(api.act.change("assign", "x", { v: 1 })).toBe("done");
				api.x = { v: 2 };
				expect(api.act.change("delete", "x")).toBe("done");
				expect(events.at(-1)).toBe("removed:x:null:runtime");
			});

			it("a member the base module created names the base module when the host deletes it", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				const module = moduleOf(api.act);
				expect(api.act.change("assign", "x", { v: 1 })).toBe("done");
				expect(delete api.x).toBe(true);
				expect(events).toEqual([`created:x:${module}:runtime`, `removed:x:${module}:runtime`]);
			});
		});

		describe("a value written over itself records no new writer", () => {
			describe.each([
				["impl:removed alone", ["impl:removed"]],
				["impl:removed and impl:changed", ["impl:removed", "impl:changed"]]
			])("with %s subscribed", (_name, heard) => {
				it("a primitive the host wrote and module code writes again names no module when deleted", async () => {
					const events = await load(path.join(FIXTURE, "base"), heard);
					await addSecond();
					api.x = 5;
					expect(api.m2.act.change("assign", "x", 5)).toBe("done");
					events.length = 0;
					expect(delete api.x).toBe(true);
					expect(events).toEqual(["removed:x:null:runtime"]);
				});

				it("a node the host created that module code writes back over itself names no module when deleted", async () => {
					const events = await load(path.join(FIXTURE, "base"), heard);
					await addSecond();
					api.y = { v: 1 };
					const held = api.y;
					expect(api.m2.act.change("assign", "y", held)).toBe("done");
					expect(api.y).toBe(held);
					events.length = 0;
					expect(delete api.y).toBe(true);
					expect(events).toEqual(["removed:y:null:runtime"]);
				});
			});
		});

		describe("a primitive written over a root member", () => {
			it("the same primitive written over itself by the host announces nothing", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				api.x = 5;
				events.length = 0;
				api.x = 5;
				expect(api.x).toBe(5);
				expect(events).toEqual([]);
			});

			it("the same primitive written over itself by module code announces nothing", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				expect(api.act.change("assign", "x", 5)).toBe("done");
				events.length = 0;
				expect(api.act.change("assign", "x", 5)).toBe("done");
				expect(api.x).toBe(5);
				expect(events).toEqual([]);
			});

			it("NaN written over NaN announces nothing", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				api.x = NaN;
				events.length = 0;
				api.x = NaN;
				expect(Number.isNaN(api.x)).toBe(true);
				expect(events).toEqual([]);
			});

			it("-0 written over +0 is announced as a change", async () => {
				const events = await load(path.join(FIXTURE, "base"));
				api.x = 0;
				events.length = 0;
				api.x = -0;
				expect(Object.is(api.x, -0)).toBe(true);
				expect(events).toEqual(["changed:x:null:runtime"]);
			});
		});

		describe("a reload that puts a module's value back at a root member", () => {
			it("a path reload names the module whose value it put back when the member is deleted", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				expect(api.m2.act.change("assign", "seed", { v: 9 })).toBe("done");
				await api.slothlet.api.reload("seed");
				expect(api.seed.v).toBe(1);
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(events).toEqual([`removed:seed:${moduleOf(api.act)}:runtime`]);
			});

			it("a path reload names the module whose value it put back over a node the host wrote", async () => {
				await load(path.join(FIXTURE, "base"));
				api.seed = { v: 9 };
				await api.slothlet.api.reload("seed");
				expect(api.seed.v).toBe(1);
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(events).toEqual([`removed:seed:${moduleOf(api.act)}:runtime`]);
			});

			it("a path reload names the module whose value it put back over a node that module's code wrote", async () => {
				await load(path.join(FIXTURE, "base"));
				expect(api.act.change("assign", "seed", { v: 9 })).toBe("done");
				await api.slothlet.api.reload("seed");
				expect(api.seed.v).toBe(1);
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(events).toEqual([`removed:seed:${moduleOf(api.act)}:runtime`]);
			});

			it("a path reload that keeps a primitive module code wrote names that module when the member is deleted", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				expect(api.m2.act.change("assign", "seed", 5)).toBe("done");
				await api.slothlet.api.reload("seed");
				expect(api.seed).toBe(5);
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(events).toEqual(["removed:seed:m2:runtime"]);
			});

			it("a module-id reload of an add at the root puts the add's member back, and its delete announces nothing", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				await api.slothlet.api.add("", path.join(FIXTURE, "other"), { id: "o1" });
				expect(api.m2.act.change("assign", "tools", { v: 9 })).toBe("done");
				await api.slothlet.api.reload("o1");
				expect(api.tools.ping()).toBe("pong");
				const events = record(["impl:removed"]);
				expect(delete api.tools).toBe(true);
				expect("tools" in api).toBe(false);
				expect(events).toEqual([]);
			});
		});

		describe("a module-id reload of a module merged into a member another module wrote over", () => {
			it("keeps the entry of the module whose write still stands, and its owner grant", async () => {
				// The owner grant: base code reads `seed` under policy deny only while base is recorded at it.
				const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
				if (permissions === "on") config.permissions = { mode: "on", policy: "deny", owner: true };
				api = await slothlet(config);
				const module = moduleOf(api.act);
				expect(api.act.change("assign", "seed", { v: 7 })).toBe("done");
				await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
				expect(history("seed")).toEqual([module, "m3"]);
				expect(api.act.readV("seed")).toBe(7);
				await api.slothlet.api.reload("m3");
				expect(api.seed.v).toBe(7);
				expect(history("seed")).toEqual([module, "m3"]);
				expect(api.act.readV("seed")).toBe(7);
			});
		});

		describe("a module-id reload that rebuilds only another module's part of a member a write still stands at", () => {
			/**
			 * Load base, which places `seed`, add base again at the root as module `m3`, merged into `seed`, and add `m2`.
			 * @param {object} [permissionsConfig] - The permissions config, in place of the suite's.
			 * @returns {Promise<void>}
			 */
			async function loadMerged(permissionsConfig) {
				if (permissionsConfig === undefined) await load(path.join(FIXTURE, "base"));
				else api = await slothlet({ base: path.join(FIXTURE, "base"), mode, runtime, silent: true, permissions: permissionsConfig });
				await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
			}

			it("keeps the host's write, its record and the entries at the member: the delete names no module", async () => {
				await loadMerged();
				const module = moduleOf(api.act);
				api.seed = { v: 7 };
				await api.slothlet.api.reload("m3");
				expect(api.seed.v).toBe(7);
				expect(history("seed")).toEqual([module, "m3"]);
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(events).toEqual(["removed:seed:null:runtime"]);
			});

			it("keeps the host's write and base code's owner grant read of it", async () => {
				await loadMerged(permissions === "on" ? { mode: "on", policy: "deny", owner: true } : undefined);
				api.seed = { v: 7 };
				await api.slothlet.api.reload("m3");
				expect(api.seed.v).toBe(7);
				expect(api.act.readV("seed")).toBe(7);
			});

			it("keeps a write by a module that held no entry at the member, with that entry: the delete names the module", async () => {
				await loadMerged();
				const module = moduleOf(api.act);
				await addSecond();
				expect(api.m2.act.change("assign", "seed", { v: 9 })).toBe("done");
				expect(history("seed")).toEqual([module, "m3", "m2"]);
				await api.slothlet.api.reload("m3");
				expect(api.seed.v).toBe(9);
				expect(history("seed")).toEqual([module, "m3", "m2"]);
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(events).toEqual(["removed:seed:m2:runtime"]);
			});

			it("keeps the writing module's owner grant read and its ownership of the member", async () => {
				await loadMerged(permissions === "on" ? { mode: "on", policy: "allow", owner: true } : undefined);
				await addSecond();
				// A rule lets m2 write over the member only for its first write: what it writes after is its own by ownership.
				const rule =
					permissions === "on" ? api.slothlet.permissions.rules.add({ caller: "m2.**", target: "seed.**:write", effect: "allow" }) : null;
				expect(api.m2.act.change("assign", "seed", { v: 9 })).toBe("done");
				if (rule !== null) expect(api.slothlet.permissions.rules.remove(rule)).toBe(true);
				await api.slothlet.api.reload("m3");
				expect(api.m2.act.readV("seed")).toBe(9);
				expect(api.m2.act.change("assign", "seed", { v: 10 })).toBe("done");
				expect(api.seed.v).toBe(10);
			});
		});

		describe.each(["seed", "m2", "act"])("a change made while a reload of %s runs", (target) => {
			it.each([
				["the host", () => (api.z = { v: 2 }), "null"],
				["module code", () => api.m2.act.change("assign", "z", { v: 2 }), "m2"]
			])("a write by %s stands after the reload, and the delete names its writer", async (_name, write, writer) => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				expect(api.m2.act.change("assign", "z", { v: 1 })).toBe("done");
				const reload = await startReload(target);
				write();
				expect(api.z.v).toBe(2);
				await reload.release();
				expect(api.z.v).toBe(2);
				const events = record(["impl:removed"]);
				expect(delete api.z).toBe(true);
				expect(events).toEqual([`removed:z:${writer}:runtime`]);
			});

			it("a delete by the host stands after the reload", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				expect(api.m2.act.change("assign", "z", { v: 1 })).toBe("done");
				const reload = await startReload(target);
				expect(delete api.z).toBe(true);
				await reload.release();
				expect("z" in api).toBe(false);
			});
		});

		describe.each(HEARD)("a module-id reload of a module merged into a written member, with %s subscribed", (_name, heard) => {
			/**
			 * Load base, which places `seed`, add base again at the root as module `m3`, merged into `seed`, and add `m2`.
			 * @returns {Promise<Array<string>>} The record of the events subscribed.
			 */
			async function loadMerged() {
				const events = await load(path.join(FIXTURE, "base"), heard);
				await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
				await addSecond();
				return events;
			}

			it("keeps the host as the writer when the host changes the node it wrote while the reload runs", async () => {
				const events = await loadMerged();
				api.seed = { v: 7 };
				const reload = await startReload("m3");
				api.seed.extra = 1;
				await reload.release();
				expect(api.seed.v).toBe(7);
				expect(api.seed.extra).toBe(1);
				events.length = 0;
				expect(delete api.seed).toBe(true);
				expect("seed" in api).toBe(false);
				expect(events).toEqual(["removed:seed:null:runtime"]);
			});

			it("keeps module code as the writer, with its entry, when the host changes the node it wrote while the reload runs", async () => {
				const events = await loadMerged();
				const module = moduleOf(api.act);
				expect(api.m2.act.change("assign", "seed", { v: 9 })).toBe("done");
				const reload = await startReload("m3");
				api.seed.extra = 2;
				await reload.release();
				expect(api.seed.v).toBe(9);
				expect(api.seed.extra).toBe(2);
				expect(history("seed")).toEqual([module, "m3", "m2"]);
				events.length = 0;
				expect(delete api.seed).toBe(true);
				expect(events).toEqual(["removed:seed:m2:runtime"]);
			});

			it("takes the host's write away when the reload puts its module's members into the node the host wrote", async () => {
				const events = await loadMerged();
				api.seed = { w: 7 };
				await api.slothlet.api.reload("m3");
				expect(api.seed.w).toBe(7);
				expect(api.seed.v).toBe(1);
				events.length = 0;
				expect(delete api.seed).toBe(true);
				expect("seed" in api).toBe(false);
				expect(events).toEqual([]);
			});

			it("takes module code's write and its entry away when the reload puts its module's members into the node it wrote", async () => {
				const events = await loadMerged();
				const module = moduleOf(api.act);
				expect(api.m2.act.change("assign", "seed", { w: 9 })).toBe("done");
				expect(history("seed")).toEqual([module, "m3", "m2"]);
				await api.slothlet.api.reload("m3");
				expect(api.seed.w).toBe(9);
				expect(api.seed.v).toBe(1);
				expect(history("seed")).toEqual([module, "m3"]);
				events.length = 0;
				expect(delete api.seed).toBe(true);
				expect(events).toEqual([]);
			});
		});

		describe.each(HEARD)("an add at the root of a module merged into a written member, with %s subscribed", (_name, heard) => {
			it.each([
				["the host", () => (api.seed = { w: 7 }), false],
				["module code", () => api.m2.act.change("assign", "seed", { w: 9 }), true]
			])("takes the write by %s away when the add puts its module's members into the node it wrote", async (_who, write, entry) => {
				const events = await load(path.join(FIXTURE, "base"), heard);
				await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
				await addSecond();
				const module = moduleOf(api.act);
				write();
				expect(history("seed")).toEqual(entry ? [module, "m3", "m2"] : [module, "m3"]);
				await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m4" });
				expect(api.seed.v).toBe(1);
				expect(history("seed")).toEqual([module, "m3", "m4"]);
				events.length = 0;
				expect(delete api.seed).toBe(true);
				expect("seed" in api).toBe(false);
				expect(events).toEqual([]);
			});
		});

		describe.each(HEARD)("a merge one level down into the node written at a root member, with %s subscribed", (_name, heard) => {
			/**
			 * Load `nest`, which places `seed.sub.a`, add it again at the root as module `m3`, merged into `seed`, and add `m2`.
			 * @returns {Promise<Array<string>>} The record of the events subscribed.
			 */
			async function loadNested() {
				const events = await load(NEST, heard);
				await api.slothlet.api.add("", NEST, { id: "m3" });
				await addSecond();
				return events;
			}

			describe.each([
				["a module-id reload of m3", () => api.slothlet.api.reload("m3"), []],
				["an add at the root of the folder as m4", () => api.slothlet.api.add("", NEST, { id: "m4" }), ["m4"]]
			])("by %s", (_how, merge, added) => {
				it.each([
					["the host", () => (api.seed = { sub: { q: 1 } }), false],
					["module code", () => api.m2.act.change("assign", "seed", { sub: { q: 1 } }), true]
				])("takes the write by %s and its entry away", async (_who, write, entry) => {
					const events = await loadNested();
					const placed = history("seed");
					write();
					expect(api.seed.sub.q).toBe(1);
					expect(history("seed")).toEqual(entry ? [...placed, "m2"] : placed);
					await merge();
					expect(api.seed.sub.q).toBe(1);
					expect(api.seed.sub.a()).toBe("a");
					expect(history("seed")).toEqual([...placed, ...added]);
					events.length = 0;
					expect(delete api.seed).toBe(true);
					expect("seed" in api).toBe(false);
					expect(events).toEqual([]);
				});
			});
		});

		describe.each([
			["a path reload of seed", "seed", false],
			["a module-id reload of m3, merged into seed", "m3", true]
		])("a change to the very member %s rebuilds, made while it runs", (_reloadName, target, merged) => {
			describe.each(HEARD)("with %s subscribed", (_name, heard) => {
				/**
				 * Load base, which places `seed`, add `m2`, and for a module-id reload add base again at the root as `m3`.
				 * @returns {Promise<Array<string>>} The record of the events subscribed.
				 */
				async function loadFor() {
					const events = await load(path.join(FIXTURE, "base"), heard);
					if (merged) await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
					await addSecond();
					return events;
				}

				it.each([
					["the host", () => (api.seed = { v: 5 }), "null"],
					["module code", () => api.m2.act.change("assign", "seed", { v: 5 }), "m2"]
				])("a write by %s stands after the reload, and the delete names its writer", async (_who, write, writer) => {
					const events = await loadFor();
					const reload = await startReload(target);
					write();
					expect(api.seed.v).toBe(5);
					await reload.release();
					expect(api.seed.v).toBe(5);
					events.length = 0;
					expect(delete api.seed).toBe(true);
					expect(events).toEqual([`removed:seed:${writer}:runtime`]);
				});

				it.each([
					["the host", () => delete api.seed, true],
					["module code", () => api.m2.act.change("delete", "seed"), "done"]
				])("a delete by %s stands after the reload", async (_who, remove, answer) => {
					const events = await loadFor();
					const reload = await startReload(target);
					expect(remove()).toBe(answer);
					expect("seed" in api).toBe(false);
					events.length = 0;
					await reload.release();
					expect("seed" in api).toBe(false);
					expect(api.seed).toBe(undefined);
					expect(Object.keys(api)).not.toContain("seed");
					// The reload announces what it rebuilds (source "reload"); nothing at the root is announced as changed at runtime.
					expect(events.filter((line) => line.endsWith(":runtime"))).toEqual([]);
				});
			});
		});

		describe.each(HEARD)(
			"a write made while a module-id reload of m3 and a full reload run at once, with %s subscribed",
			(_name, heard) => {
				it.each([
					["the host", "a full reload started while the module-id reload runs", () => (api.seed = { v: 5 }), "null", "m3", null],
					[
						"module code",
						"a full reload started while the module-id reload runs",
						() => api.m2.act.change("assign", "seed", { v: 5 }),
						"m2",
						"m3",
						null
					],
					["the host", "a module-id reload started while the full reload runs", () => (api.seed = { v: 5 }), "null", null, "m3"],
					[
						"module code",
						"a module-id reload started while the full reload runs",
						() => api.m2.act.change("assign", "seed", { v: 5 }),
						"m2",
						null,
						"m3"
					]
				])(
					"a write by %s, %s, stands after both, and the delete names its writer",
					async (_who, _nesting, write, writer, first, second) => {
						await load(path.join(FIXTURE, "base"));
						await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
						await addSecond();
						const module = moduleOf(api.act);
						const reload = await startReload(first);
						write();
						const other = second === null ? api.slothlet.reload() : api.slothlet.api.reload(second);
						await reload.release();
						await other;
						expect(api.seed.v).toBe(5);
						expect(history("seed")).toEqual(writer === "null" ? [module, "m3"] : [module, "m3", "m2"]);
						// The full reload gives the instance new lifecycle handlers: the record is subscribed to them.
						const events = record(heard);
						expect(delete api.seed).toBe(true);
						expect("seed" in api).toBe(false);
						expect(events).toEqual([`removed:seed:${writer}:runtime`]);
					}
				);
			}
		);

		describe.each(HEARD)("a full reload of a member a write stands at, with %s subscribed", (_name, heard) => {
			/**
			 * Load base, which places `seed`, add base again at the root as module `m3`, merged into `seed`, and add `m2`.
			 * @returns {Promise<void>}
			 */
			async function loadMerged() {
				await load(path.join(FIXTURE, "base"), heard);
				await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m3" });
				await addSecond();
			}

			describe.each([
				["a full reload", () => api.slothlet.reload()],
				["a full reload that keeps the instance id", () => api.slothlet.reload({ instance: "keep" })]
			])("by %s", (_how, reload) => {
				it.each([
					["the host", () => (api.seed = { v: 5 }), "null"],
					["module code", () => api.m2.act.change("assign", "seed", { v: 5 }), "m2"]
				])("keeps the write by %s with the entries at the member, and the delete names its writer", async (_who, write, writer) => {
					await loadMerged();
					const module = moduleOf(api.act);
					write();
					const entries = writer === "null" ? [module, "m3"] : [module, "m3", "m2"];
					expect(history("seed")).toEqual(entries);
					await reload();
					expect(api.seed.v).toBe(5);
					expect(history("seed")).toEqual(entries);
					// The full reload gives the instance new lifecycle handlers: the record is subscribed to them.
					const events = record(heard);
					expect(delete api.seed).toBe(true);
					expect("seed" in api).toBe(false);
					expect(events).toEqual([`removed:seed:${writer}:runtime`]);
				});

				it.each([
					["a member module code created", () => expect(api.m2.act.change("assign", "x", { v: 1 })).toBe("done")],
					[
						"module code's write over a member the host created",
						() => {
							api.x = { v: 0 };
							expect(api.m2.act.change("assign", "x", { v: 1 })).toBe("done");
						}
					]
				])("keeps %s with the writing module's entry, and the delete names it", async (_what, write) => {
					await loadMerged();
					write();
					expect(history("x")).toEqual(["m2"]);
					await reload();
					expect(api.x.v).toBe(1);
					expect(history("x")).toEqual(["m2"]);
					const events = record(heard);
					expect(delete api.x).toBe(true);
					expect("x" in api).toBe(false);
					expect(events).toEqual(["removed:x:m2:runtime"]);
				});
			});

			it.each([
				["the host", () => (api.seed = { v: 5 })],
				["module code", () => api.m2.act.change("assign", "seed", { v: 5 })]
			])("takes the write by %s and its entry away when an add made while it runs merges into the node it stored", async (_who, write) => {
				await loadMerged();
				const module = moduleOf(api.act);
				write();
				const reload = await startReload(null);
				const adding = api.slothlet.api.add("", NEST, { id: "m4" });
				await reload.release();
				await adding;
				// A lazy node the reload rebuilt loads on its first call: the call is awaited.
				expect(await api.seed.sub.a()).toBe("a");
				expect(history("seed")).toEqual([module, "m3", "m4"]);
				const events = record(heard);
				expect(delete api.seed).toBe(true);
				expect("seed" in api).toBe(false);
				expect(events).toEqual([]);
			});
		});

		/**
		 * Start an add at the root of `base` as module `m4`, and hold it while it places `seed`, after it placed `act`: the
		 * primitive the host left at `seed` cannot take base's node, so the add reports it through `impl:error` and waits for
		 * its subscribers, of which this one waits for the gate. What the add has done when it reports is read there.
		 * @returns {Promise<{atGate: {done: boolean, recorded: boolean}, release: function(): Promise<void>}>} What the add had
		 *   done at the gate, and a function that opens the gate and waits for the add to end.
		 */
		async function holdAddAtSeed() {
			api.seed = 7;
			let enter;
			let open;
			const entered = new Promise((resolve) => (enter = resolve));
			const opened = new Promise((resolve) => (open = resolve));
			openGate = open;
			let done = false;
			let atGate = null;
			api.slothlet.lifecycle.on("impl:error", async (data) => {
				if (atGate !== null || data.path.join(".") !== "seed") return;
				atGate = { done, recorded: recorded("m4") };
				enter();
				await opened;
			});
			const adding = api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m4" });
			const settled = adding.then(
				() => (done = true),
				() => (done = true)
			);
			const reached = await Promise.race([entered.then(() => true), settled.then(() => false)]);
			if (!reached) throw new Error("the add ended before it reported the primitive at seed");
			return {
				atGate,
				release: async () => {
					open();
					openGate = null;
					await adding;
				}
			};
		}

		describe.each(HEARD)("a write made at a key an add at the root placed, before the add returns, with %s subscribed", (_name, heard) => {
			it.each([
				["the host", () => (api.act = { v: 5 }), "null"],
				["module code", () => api.m2.act.change("assign", "act", { v: 5 }), "m2"]
			])("the write by %s stands with its writer's entry, and the delete names its writer", async (_who, write, writer) => {
				const events = await load(path.join(FIXTURE, "base"), heard);
				await addSecond();
				const module = moduleOf(api.act);
				// The add places `act`, then `seed`, and is held while it places `seed`: it has placed `act` and has yet to
				// record itself or return.
				const add = await holdAddAtSeed();
				expect(add.atGate).toEqual({ done: false, recorded: false });
				write();
				await add.release();
				expect(api.act.v).toBe(5);
				expect(history("act")).toEqual(writer === "null" ? [module, "m4"] : [module, "m4", "m2"]);
				events.length = 0;
				expect(delete api.act).toBe(true);
				expect("act" in api).toBe(false);
				expect(events).toEqual([`removed:act:${writer}:runtime`]);
			});
		});

		describe.each(HEARD)("a write made at a key while an add at the root places it, with %s subscribed", (_name, heard) => {
			it.each([
				["the host", () => (api.seed = { v: 5 }), "null"],
				["module code", () => api.m2.act.change("assign", "seed", { v: 5 }), "m2"]
			])(
				"the write by %s, which the add then merges into, stands with its writer's entry, and the delete names its writer",
				async (_who, write, writer) => {
					const events = await load(path.join(FIXTURE, "base"), heard);
					await addSecond();
					// The add is held inside its placement of `seed`, before it places `seed` in the second tree: the write is made
					// at the key it is placing, and the rest of the placement merges into the node the write stored.
					const add = await holdAddAtSeed();
					expect(add.atGate).toEqual({ done: false, recorded: false });
					write();
					await add.release();
					expect(api.seed.v).toBe(5);
					const held = history("seed");
					expect(held).toContain("m4");
					if (writer === "m2") expect(held).toContain("m2");
					events.length = 0;
					expect(delete api.seed).toBe(true);
					expect("seed" in api).toBe(false);
					expect(events).toEqual([`removed:seed:${writer}:runtime`]);
				}
			);
		});

		/**
		 * Start an add at the root of `held` as module `m4`, and hold it while it merges its `seed` into the node base placed
		 * there: a lazy add loads the folder's file during that merge, and the file waits at its top level on the gate this
		 * sets. An eager add loads every file before it places anything, so the rows run in lazy mode alone.
		 * @returns {Promise<{atGate: {placing: boolean, recorded: boolean}, release: function(): Promise<void>}>} What the
		 *   add had done at the gate, and a function that opens the gate and waits for the add to end.
		 */
		async function holdAddInSeedMerge() {
			let enter;
			let open;
			const entered = new Promise((resolve) => (enter = resolve));
			const opened = new Promise((resolve) => (open = resolve));
			let atGate = null;
			globalThis[GATE] = {
				enter: () => {
					// The add places `early` before `seed`.
					atGate = { placing: "early" in api, recorded: recorded("m4") };
					enter();
				},
				opened
			};
			openGate = () => {
				delete globalThis[GATE];
				open();
			};
			const adding = api.slothlet.api.add("", path.join(FIXTURE, "held"), { id: "m4" });
			const reached = await Promise.race([
				entered.then(() => true),
				adding.then(
					() => false,
					() => false
				)
			]);
			if (!reached) throw new Error("the add ended before it reached the gate in held/seed/part.mjs");
			return {
				atGate,
				release: async () => {
					openGate();
					openGate = null;
					await adding;
				}
			};
		}

		(mode === "lazy" ? describe.each(HEARD) : describe.skip.each(HEARD))(
			"a write made at a key while an add at the root merges into the node already there, with %s subscribed",
			(_name, heard) => {
				it.each([
					["the host", () => (api.seed = { v: 5 }), "null"],
					["module code", () => api.m2.act.change("assign", "seed", { v: 5 }), "m2"]
				])("the write by %s stands with its writer's entry, and the delete names its writer", async (_who, write, writer) => {
					const events = await load(path.join(FIXTURE, "base"), heard);
					await addSecond();
					// The node base placed at `seed` is loaded before the add, which merges into it.
					expect(api.seed.v).toBe(1);
					// The add has placed `early` and is held while it merges `seed`: it has yet to record itself or return.
					const add = await holdAddInSeedMerge();
					expect(add.atGate).toEqual({ placing: true, recorded: false });
					write();
					await add.release();
					expect(api.seed.v).toBe(5);
					if (writer === "m2") expect(history("seed")).toContain("m2");
					events.length = 0;
					expect(delete api.seed).toBe(true);
					expect("seed" in api).toBe(false);
					expect(events).toEqual([`removed:seed:${writer}:runtime`]);
				});
			}
		);

		describe.each(HEARD)(
			"a write made at a key while an add at the root merges into a built-in object the host left there, with %s subscribed",
			(_name, heard) => {
				it.each([
					["the host", () => (api.seed = { v: 5 }), "null"],
					["module code", () => api.m2.act.change("assign", "seed", { v: 5 }), "m2"]
				])("the write by %s stands with its writer's entry, and the delete names its writer", async (_who, write, writer) => {
					const events = await load(path.join(FIXTURE, "base"), heard);
					await addSecond();
					// The root holds a built-in object as it is, not as a node: the add merges its `seed` into it, waits for that merge,
					// and is handed the object back. The write is made inside the merge.
					api.seed = new Map([["k", 3]]);
					const assignment = resolveWrapper(api.act).____slothlet.builders.apiAssignment;
					const merge = assignment.mergeApiObjects;
					let written = 0;
					assignment.mergeApiObjects = async function (...args) {
						await merge.apply(this, args);
						if (written++ === 0) write();
					};
					await api.slothlet.api.add("", path.join(FIXTURE, "base"), { id: "m4" });
					expect(written).toBeGreaterThan(0);
					expect(api.seed.v).toBe(5);
					if (writer === "m2") expect(history("seed")).toContain("m2");
					events.length = 0;
					expect(delete api.seed).toBe(true);
					expect("seed" in api).toBe(false);
					expect(events).toEqual([`removed:seed:${writer}:runtime`]);
				});
			}
		);

		describe("two path reloads made at once", () => {
			it("each puts its module's value back at its own member and drops the record of who wrote over it", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				expect(api.m2.act.change("assign", "seed", { v: 9 })).toBe("done");
				await api.slothlet.api.add("", path.join(FIXTURE, "other"), { id: "o1" });
				expect(api.m2.act.change("assign", "tools", { v: 9 })).toBe("done");
				await Promise.all([api.slothlet.api.reload("seed"), api.slothlet.api.reload("tools")]);
				expect(api.seed.v).toBe(1);
				expect(api.tools.ping()).toBe("pong");
				expect(history("seed")).not.toContain("m2");
				expect(history("tools")).not.toContain("m2");
				const events = record(["impl:removed"]);
				expect(delete api.seed).toBe(true);
				expect(delete api.tools).toBe(true);
				expect(events).toEqual([`removed:seed:${moduleOf(api.act)}:runtime`]);
			});
		});

		describe.each([
			["impl:removed alone", ["impl:removed"]],
			["impl:removed and impl:changed", ["impl:removed", "impl:changed"]],
			["every impl:* event", ["impl:created", "impl:changed", "impl:removed"]]
		])("an assignment that only runs an accessor's setter, with %s subscribed", (_name, heard) => {
			it("keeps the accessor's writer: the host's accessor names no module when deleted", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				let held;
				Object.defineProperty(api, "acc", {
					get: () => held,
					set: (value) => {
						held = value;
					},
					configurable: true,
					enumerable: true
				});
				const events = record(heard);
				expect(api.m2.act.change("reflectSet", "acc", 3)).toBe("done");
				expect(held).toBe(3);
				expect(api.acc).toBe(3);
				expect(delete api.acc).toBe(true);
				expect(events).toEqual(["removed:acc:null:runtime"]);
			});
		});

		describe("a remove of the module that wrote a root member", () => {
			it("a primitive the removed module wrote names no module when deleted, as one the host wrote still does", async () => {
				await load(path.join(FIXTURE, "base"));
				await addSecond();
				api.w = 1;
				expect(api.m2.act.change("assign", "z", 7)).toBe("done");
				await api.slothlet.api.remove("m2");
				expect(api.z).toBe(7);
				const events = record(["impl:removed"]);
				expect(delete api.z).toBe(true);
				expect(delete api.w).toBe(true);
				expect(events).toEqual(["removed:z:null:runtime", "removed:w:null:runtime"]);
			});
		});
	}
);
