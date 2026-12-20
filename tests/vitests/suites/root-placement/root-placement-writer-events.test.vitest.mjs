/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-writer-events.test.vitest.mjs
 *	@Date: 2026-12-19T17:36:17-08:00 (1797730577)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:26:14-08:00 (1797733574)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which module the runtime `impl:*` events of an api root member name: the writer of the value (#1717).
 * @description
 * A member of the api root changed at runtime is announced once, by the runtime event, naming the module that wrote
 * the value the event is about (`null` for the host):
 * - a node module code puts back at its top-level path is announced once, as a change of what the path holds, whether
 *   another value or nothing stood there; a node written over itself announces nothing, by the host as by module code;
 * - a member created at a key an add placed after a delete emptied it names its writer, not the add's module;
 * - a delete names the module that wrote the value it removes, on a key an add placed and on any other key alike, and
 *   still does after a full reload kept the value.
 * Eager and lazy, async and live, permissions off and on. The answers each change gives match a plain object's.
 *
 * Fixtures: `api_tests/api_test_put_back` (`r/act.mjs` sets, keeps, puts back and deletes `self.w`), and
 * `api_tests/api_test_root_placement` (`base/`, `other/`).
 *
 * @module tests/vitests/suites/root-placement/root-placement-writer-events
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const PUT_BACK = path.resolve("api_tests/api_test_put_back");
const FIXTURE = path.resolve("api_tests/api_test_root_placement");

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

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load a base and record every `impl:*` event from then on.
		 * @param {string} base - The base folder.
		 * @returns {Promise<Array<string>>} The record, one `event:path:module:source` line per event.
		 */
		async function load(base) {
			const config = { base, mode, runtime, silent: true };
			if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
			api = await slothlet(config);
			return record();
		}

		/**
		 * Record every `impl:*` event from now on.
		 * @returns {Array<string>} The record, one `event:path:module:source` line per event.
		 */
		function record() {
			const events = [];
			for (const event of ["impl:created", "impl:changed", "impl:removed"])
				api.slothlet.lifecycle.on(event, (data) => {
					events.push(`${event.slice(5)}:${data.path.join(".")}:${data.module}:${data.source}`);
				});
			return events;
		}

		/**
		 * The module a node of the base load runs as.
		 * @param {*} node - A node of the base load.
		 * @returns {string} Its module id.
		 */
		const moduleOf = (node) => resolveWrapper(node).____slothletInternal.moduleID;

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

			it("module code's put-back after a delete is one impl:changed, from the runtime, naming the module", async () => {
				const events = await load(PUT_BACK);
				const module = moduleOf(api.r.act);
				await api.r.act.set({ t: 1 });
				await api.r.act.keep();
				await api.r.act.remove();
				expect(events.at(-1)).toBe(`removed:w:${module}:runtime`);
				events.length = 0;
				await api.r.act.restore();
				expect(api.w.t).toBe(1);
				expect(events).toEqual([`changed:w:${module}:runtime`]);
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
	}
);
