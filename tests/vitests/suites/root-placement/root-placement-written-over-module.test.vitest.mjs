/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/root-placement/root-placement-written-over-module.test.vitest.mjs
 *	@Date: 2026-12-19T16:09:04-08:00 (1797725344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:23:28-08:00 (1797726208)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which runtime write over a root key an add placed decides its delete, and which module the events name (#1717).
 * @description
 * A write over a key an `api.slothlet.api.add()` placed counts only when it was made after the add placed the key: a
 * member the host wrote before an add merged into it holds the add's members, so its delete announces nothing. A write
 * module code makes over a placed key is that module's, whatever it writes (an object, a primitive, a definition): the
 * `impl:changed` and the `impl:removed` of a later delete name the writing module, and only a value the host wrote is
 * named `null`. A member the host creates after a placed key was deleted is the host's, not the add's. A member assigned
 * an object and then fixed is held as a node, so a definition naming the object first assigned answers `false` where a
 * plain object answers `true`, and one naming the value read back from the member answers `true`. Eager and lazy, async
 * and live, permissions off and on. The answers each change gives match a plain object's.
 *
 * Fixtures: `api_tests/api_test_root_placement` (`base/`, `other/`).
 *
 * @module tests/vitests/suites/root-placement/root-placement-written-over-module
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const FIXTURE = path.resolve("api_tests/api_test_root_placement");

const MATRIX = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "on"].map((permissions) => ({ mode, runtime, permissions })))
);

/** Each way an add puts a key on the root: the add, and the key it placed. */
const LAYOUTS = {
	"an add at the root of in-memory exports": {
		add: (api) => api.slothlet.api.add("", { exports: { rootping: () => "rp" } }),
		key: "rootping"
	},
	"an add at the root of a folder": { add: (api) => api.slothlet.api.add("", path.join(FIXTURE, "other")), key: "tools" },
	"a plain add": { add: (api) => api.slothlet.api.add("plug", path.join(FIXTURE, "other")), key: "plug" },
	"a versioned add": {
		add: (api) => api.slothlet.api.add("authv", path.join(FIXTURE, "other"), { version: { tag: "v1" } }),
		key: "v1"
	}
};

/** Each write the base module's code makes over a key, through `self`: the route and the value. */
const MODULE_WRITES = {
	"assigns an object": ["assign", { v: 9 }],
	"assigns a primitive": ["assign", 5],
	"defines an object": ["define", { v: 9 }],
	"defines a primitive": ["define", 5]
};

/**
 * Run a change, answering what it returned or the code of what it threw.
 * @param {function(): *} change - The change.
 * @returns {*} Its answer.
 */
function answer(change) {
	try {
		return change();
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}

describe.each(MATRIX)(
	"runtime writes over a placed root key — $mode / $runtime / permissions $permissions",
	({ mode, runtime, permissions }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		/**
		 * Load the base and record every runtime `impl:*` event from then on.
		 * @returns {Promise<Array<string>>} The record, one `event:path:module` line per event.
		 */
		async function load() {
			const config = { base: path.join(FIXTURE, "base"), mode, runtime, silent: true };
			if (permissions === "on") config.permissions = { mode: "on", policy: "allow" };
			api = await slothlet(config);
			const events = [];
			for (const event of ["impl:created", "impl:changed", "impl:removed"])
				api.slothlet.lifecycle.on(event, (data) => {
					if (data.source === "runtime") events.push(`${event.slice(5)}:${data.path.join(".")}:${data.module}`);
				});
			return events;
		}

		/** The module the base load's code runs as. */
		const baseModule = () => resolveWrapper(api.act).____slothletInternal.moduleID;

		describe.each([
			["of a folder", () => path.join(FIXTURE, "other")],
			["of in-memory exports", () => ({ exports: { extra: () => "x" } })]
		])("an add %s merged into a member the host wrote before it", (_name, source) => {
			it("announces nothing when the member is deleted: the add's members live there", async () => {
				const events = await load();
				api.cfg = { a: 1 };
				await api.slothlet.api.add("cfg", source());
				const twin = { cfg: { a: 1 } };
				const answers = [delete api.cfg, "cfg" in api];
				expect(answers).toEqual([delete twin.cfg, "cfg" in twin]);
				expect(events).toEqual(["created:cfg:null"]);
			});

			it("announces the delete once the host writes over the member after the add, naming no module", async () => {
				const events = await load();
				api.cfg = { a: 1 };
				const id = await api.slothlet.api.add("cfg", source());
				api.cfg = { b: 2 };
				expect(delete api.cfg).toBe(true);
				expect(events).toEqual(["created:cfg:null", `changed:cfg:${id}`, "removed:cfg:null"]);
			});
		});

		describe.each(Object.entries(LAYOUTS))("%s", (_name, { add, key }) => {
			describe.each(Object.entries(MODULE_WRITES))("when the base module's code %s over the key", (_write, [route, value]) => {
				it("names the base module in the impl:changed and in the impl:removed of the host's delete", async () => {
					const events = await load();
					await add(api);
					expect(api.act.change(route, key, value)).toBe("done");
					const twin = { held: {} };
					twin.held = value;
					const answers = [delete api[key], key in api];
					expect(answers).toEqual([delete twin.held, "held" in twin]);
					const module = baseModule();
					expect(events).toEqual([`changed:${key}:${module}`, `removed:${key}:${module}`]);
				});
			});
		});

		it("names no module for a member the host creates after the key an add at the root placed was deleted", async () => {
			const events = await load();
			await api.slothlet.api.add("", { exports: { rootping: () => "rp" } });
			const twin = { rootping: () => "rp" };
			const answers = [delete api.rootping, (api.rootping = 7), api.rootping];
			expect(answers).toEqual([delete twin.rootping, (twin.rootping = 7), twin.rootping]);
			expect(events).toEqual(["created:rootping:null"]);
		});

		it("a member assigned an object and then fixed takes a definition naming the value read back, not the object first assigned", async () => {
			await load();
			const run = (target) => {
				const original = { v: 1 };
				target.late = original;
				const fixed = answer(() => Reflect.defineProperty(target, "late", { writable: false, configurable: false }));
				return [
					fixed,
					answer(() => Reflect.defineProperty(target, "late", { value: original })),
					answer(() => Reflect.defineProperty(target, "late", { value: target.late })),
					target.late.v
				];
			};
			expect(run({})).toEqual([true, true, true, 1]);
			expect(run(api)).toEqual([true, false, true, 1]);
		});
	}
);
