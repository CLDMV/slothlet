/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-remove-merged-accessor-restore.test.vitest.mjs
 *	@Date: 2026-12-22T14:16:26-08:00 (1797977786)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:11:19-08:00 (1798251079)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A removal puts the surviving owner's member back as that owner holds it, accessor or data.
 * @description
 * When a module takes over a member of another module's node and is removed, the member comes back as the
 * surviving owner holds it: an accessor the base holds comes back an accessor reading the base's answer (never
 * as a data member holding the base's getter, and the removal never throws), a data member the base holds comes
 * back data reading the base's value, a setter the base holds runs for a write through the node again, and
 * setter-only accessors the module added are taken back with its other members. Under replace the removal also
 * takes back the accessors the module placed outside the enumerable string keys — a non-enumerable one, a
 * symbol-keyed one and one its value's prototype holds — and leaves the node's prototype as the surviving
 * owner's value has it. Every row runs the same steps on a plain twin and on the node, whole and scoped, in
 * eager and lazy, async and live.
 *
 * Fixtures (written at run time): `h/mixa.mjs`, `h/mixb.mjs`, `h/sso.mjs` and `h/wide.mjs` as the base loads,
 * and the added modules under `x/`.
 *
 * @module tests/vitests/suites/addapi/addapi-remove-merged-accessor-restore
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import fs from "node:fs/promises";
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const testDir = path.join(import.meta.dirname, "temp-2186-accessor-restore");
const baseDir = path.join(testDir, "base");

/**
 * The added module's files: one per shape, added over the base's member of the same name.
 */
const X_DIR = "x";

/**
 * Write the fixture folders the suite mounts.
 * @returns {Promise<void>}
 */
async function setupFixtures() {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(path.join(baseDir, "h"), { recursive: true });
	await fs.mkdir(path.join(testDir, X_DIR), { recursive: true });
	// The base holds an accessor; the added module holds data of the same name.
	await fs.writeFile(path.join(baseDir, "h", "mixa.mjs"), 'export default { plain: 1, get k() { return "base-acc"; } };\n');
	await fs.writeFile(path.join(testDir, X_DIR, "a.mjs"), 'export default { plain: 2, k: "x-data" };\n');
	// The base holds data; the added module holds an accessor of the same name.
	await fs.writeFile(path.join(baseDir, "h", "mixb.mjs"), 'export default { plain: 1, k: "base-data" };\n');
	await fs.writeFile(path.join(testDir, X_DIR, "b.mjs"), 'export default { plain: 2, get k() { return "x-acc"; } };\n');
	// Setter-only accessors on both sides, and one the added module adds.
	await fs.writeFile(path.join(baseDir, "h", "sso.mjs"), "export default { plain: 1, set so(v) { this.baseMark = v; } };\n");
	await fs.writeFile(
		path.join(testDir, X_DIR, "c.mjs"),
		"export default { plain: 2, set so(v) { this.xMark = v; }, set so2(v) { this.so2Mark = v; } };\n"
	);
	// The added module places accessors outside the enumerable string keys, and one its value's
	// prototype holds.
	await fs.writeFile(
		path.join(testDir, X_DIR, "d.mjs"),
		[
			'const S = Symbol.for("restore-wide-s");',
			'const proto = { get pg() { return "x-pg"; } };',
			"const out = { __proto__: proto, plain: 2 };",
			'Object.defineProperty(out, "so2", { set(v) { this.so2Mark = v; }, enumerable: true, configurable: true });',
			'Object.defineProperty(out, "hid", { get() { return "x-hid"; }, enumerable: false, configurable: true });',
			'Object.defineProperty(out, S, { get() { return "x-sym"; }, enumerable: true, configurable: true });',
			"export default out;",
			""
		].join("\n")
	);
	await fs.writeFile(path.join(baseDir, "h", "wide.mjs"), "export default { plain: 1 };\n");
	// The reload rows: the base's member starts as an accessor and the base's file is edited to a plain
	// data member mid-row; the added module holds data of the same name, and one holds an accessor the
	// add never places (a non-enumerable one, which a merge does not carry).
	await fs.writeFile(path.join(baseDir, "h", "rel.mjs"), 'export default { plain: 1, get k() { return "base-old"; } };\n');
	await fs.writeFile(path.join(testDir, X_DIR, "rel.mjs"), 'export default { plain: 2, k: "x-data" };\n');
	await fs.writeFile(
		path.join(testDir, X_DIR, "nec.mjs"),
		[
			"const out = {};",
			'Object.defineProperty(out, "k", { get() { return "x-nec"; }, enumerable: false, configurable: true });',
			"export default out;",
			""
		].join("\n")
	);
}

beforeAll(setupFixtures);
afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

/**
 * The descriptor a member answers with, reduced to the attributes a description names.
 * @param {object} target - The object to describe.
 * @param {string} key - The member's key.
 * @returns {object|null} The descriptor, or null when the member is absent.
 */
function describeMember(target, key) {
	const held = Object.getOwnPropertyDescriptor(target, key);
	if (held === undefined) return null;
	return "value" in held
		? { value: held.value, writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }
		: { get: typeof held.get, set: typeof held.set, enumerable: held.enumerable, configurable: held.configurable };
}

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const collision of ["merge", "replace", "merge-replace"]) CONFIGS.push({ mode, runtime, collision });

const WIDE_CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) WIDE_CONFIGS.push({ mode, runtime });

const RELOAD_CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) RELOAD_CONFIGS.push({ mode, runtime });

/**
 * Create an instance with this suite's matrix config and every mutation enabled.
 * @param {string} collision - The instance's api collision mode.
 * @param {string} mode - Eager or lazy.
 * @param {string} runtime - Async or live.
 * @returns {Promise<object>} Slothlet API proxy.
 */
function createInstance(collision, mode, runtime) {
	return slothlet({
		base: baseDir,
		mode,
		runtime,
		silent: true,
		api: { collision: { mode: { initial: "merge", api: collision } }, mutations: { add: true, remove: true } }
	});
}

for (const { mode, runtime, collision } of CONFIGS) {
	describe(`a removal puts the surviving owner's member back as it holds it (${mode}/${runtime}/${collision})`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		it("data over the base's accessor comes off as the base's accessor, whole", async () => {
			api = await createInstance(collision, mode, runtime);
			await api.h.mixa;
			await api.slothlet.api.add("h.mixa", path.join(testDir, X_DIR, "a.mjs"), { id: "x", collision: { mode: collision } });
			expect(api.h.mixa.plain).toBe(collision === "merge" ? 1 : 2);

			await api.slothlet.api.remove("x");

			// The base's accessor answers again: the member is described as the accessor it is, reads the
			// base's answer, and is no callable data member holding the base's getter.
			expect(api.h.mixa.plain).toBe(1);
			expect(typeof api.h.mixa.k).toBe("string");
			expect(api.h.mixa.k).toBe("base-acc");
			expect(describeMember(api.h.mixa, "k")).toEqual({
				get: "function",
				set: "undefined",
				enumerable: true,
				configurable: true
			});
		});

		it("data over the base's accessor comes off as the base's accessor, scoped", async () => {
			api = await createInstance(collision, mode, runtime);
			await api.h.mixa;
			await api.slothlet.api.add("h.mixa", path.join(testDir, X_DIR, "a.mjs"), { id: "x", collision: { mode: collision } });
			expect(api.h.mixa.plain).toBe(collision === "merge" ? 1 : 2);

			// The scoped removal answers without a throw, and the base's accessor comes back as the whole
			// removal brings it.
			await api.slothlet.api.remove("h.mixa", "x");

			expect(api.h.mixa.plain).toBe(1);
			expect(typeof api.h.mixa.k).toBe("string");
			expect(api.h.mixa.k).toBe("base-acc");
			expect(describeMember(api.h.mixa, "k")).toEqual({
				get: "function",
				set: "undefined",
				enumerable: true,
				configurable: true
			});
		});

		it("an accessor over the base's data comes off as the base's data, whole", async () => {
			api = await createInstance(collision, mode, runtime);
			await api.h.mixb;
			await api.slothlet.api.add("h.mixb", path.join(testDir, X_DIR, "b.mjs"), { id: "x", collision: { mode: collision } });
			expect(api.h.mixb.plain).toBe(collision === "merge" ? 1 : 2);

			await api.slothlet.api.remove("x");

			// The base's data member answers again, described as the data it is.
			expect(api.h.mixb.plain).toBe(1);
			expect(api.h.mixb.k).toBe("base-data");
			expect(describeMember(api.h.mixb, "k")).toEqual({
				value: "base-data",
				writable: true,
				enumerable: true,
				configurable: true
			});
		});

		it("an accessor over the base's data comes off as the base's data, scoped", async () => {
			api = await createInstance(collision, mode, runtime);
			await api.h.mixb;
			await api.slothlet.api.add("h.mixb", path.join(testDir, X_DIR, "b.mjs"), { id: "x", collision: { mode: collision } });
			expect(api.h.mixb.plain).toBe(collision === "merge" ? 1 : 2);

			// The scoped removal answers without a throw, and the base's data member comes back as the
			// whole removal brings it.
			await api.slothlet.api.remove("h.mixb", "x");

			expect(api.h.mixb.plain).toBe(1);
			expect(api.h.mixb.k).toBe("base-data");
			expect(describeMember(api.h.mixb, "k")).toEqual({
				value: "base-data",
				writable: true,
				enumerable: true,
				configurable: true
			});
		});

		it("a setter the base holds runs for a write again after the removal", async () => {
			api = await createInstance(collision, mode, runtime);
			await api.h.sso;
			await api.slothlet.api.add("h.sso", path.join(testDir, X_DIR, "c.mjs"), { id: "x", collision: { mode: collision } });
			// The added module's setter runs while it is live, and its added member is there.
			api.h.sso.so = 5;
			expect(api.h.sso.xMark).toBe(collision === "merge" ? undefined : 5);
			expect(describeMember(api.h.sso, "so2")).not.toBeNull();

			await api.slothlet.api.remove("x");

			// The base's setter runs for a write through the node again, and the member the module added
			// is taken back with its others.
			expect(api.h.sso.plain).toBe(1);
			expect(describeMember(api.h.sso, "so2")).toBeNull();
			expect(describeMember(api.h.sso, "so")).toEqual({ get: "undefined", set: "function", enumerable: true, configurable: true });
			api.h.sso.so = 9;
			expect(api.h.sso.baseMark).toBe(9);
			expect(api.h.sso.xMark).toBeUndefined();
		});
	});
}

for (const { mode, runtime } of WIDE_CONFIGS) {
	describe(`a replace takes back the accessors it placed outside the enumerable string keys (${mode}/${runtime})`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		it("a non-enumerable, a symbol-keyed, a setter-only and a prototype accessor come off with the module", async () => {
			api = await createInstance("replace", mode, runtime);
			await api.h.wide;
			await api.slothlet.api.add("h.wide", path.join(testDir, X_DIR, "d.mjs"), { id: "x", collision: { mode: "replace" } });
			const S = Symbol.for("restore-wide-s");
			expect(api.h.wide.plain).toBe(2);
			expect(api.h.wide.pg).toBe("x-pg");
			expect(describeMember(api.h.wide, "hid")).not.toBeNull();

			await api.slothlet.api.remove("x");

			// Nothing the module placed is left: the members it held outside the enumerable string keys
			// are gone from the node, and the node's prototype is the base value's again, as removing the
			// same value from a plain object leaves the object's.
			expect(api.h.wide.plain).toBe(1);
			expect(describeMember(api.h.wide, "hid")).toBeNull();
			expect(describeMember(api.h.wide, S)).toBeNull();
			expect(describeMember(api.h.wide, "so2")).toBeNull();
			expect(api.h.wide.pg).toBeUndefined();
			expect(Object.getPrototypeOf(api.h.wide)).toBe(Object.getPrototypeOf({ plain: 1 }));
			expect([...Object.keys(api.h.wide)].sort()).toEqual(["plain"]);
		});
	});
}

for (const { mode, runtime } of RELOAD_CONFIGS) {
	describe(`a reload refreshes what the record holds of the base's member (${mode}/${runtime})`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		it("a removal after a module reload puts back the base's edited member, not the getter the file had before", async () => {
			api = await createInstance("merge", mode, runtime);
			// The base's member is an accessor when the module is added.
			await fs.writeFile(path.join(baseDir, "h", "rel.mjs"), 'export default { plain: 1, get k() { return "base, before the edit"; } };\n');
			await api.h.rel;
			await api.slothlet.api.add("h.rel", path.join(testDir, X_DIR, "rel.mjs"), { id: "x", collision: { mode: "merge" } });

			// The base's file is edited to a plain data member, and the module reload of the root rebuilds it.
			await fs.writeFile(path.join(baseDir, "h", "rel.mjs"), 'export default { plain: 1, k: "base, after the edit" };\n');
			await api.slothlet.api.reload(".");

			// A removal puts back what the record holds now: the edited data, not the getter the file had
			// before the reload.
			await api.slothlet.api.remove("x");
			expect(api.h.rel.k).toBe("base, after the edit");
			expect(describeMember(api.h.rel, "k")).toEqual({
				value: "base, after the edit",
				writable: true,
				enumerable: true,
				configurable: true
			});
		});

		it("a reload of the module whose accessor never landed keeps the base's data member", async () => {
			api = await createInstance("merge-replace", mode, runtime);
			await api.h.mixb;
			// x's accessor is non-enumerable: a merge carries only enumerable string keys, so the member
			// never lands on the node and the base's data answers.
			await api.slothlet.api.add("h.mixb", path.join(testDir, X_DIR, "nec.mjs"), { id: "x", collision: { mode: "merge-replace" } });
			expect(api.h.mixb.k).toBe("base-data");

			// Reloading the module must not disturb the member the add never placed.
			await api.slothlet.api.reload("x");
			expect(api.h.mixb.k).toBe("base-data");
		});
	});
}

for (const mode of ["eager", "lazy"]) {
	describe(`a removal leaves ordinary members as their owners hold them (${mode})`, () => {
		const dir = path.join(testDir, `own-${mode}`);
		const base = path.join(dir, "base");
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
			delete globalThis.__slothlet2186runs;
		});

		/**
		 * Write one fixture file of these rows.
		 * @param {string} file - The path under the rows' folder.
		 * @param {string} source - The file's content.
		 * @returns {Promise<string>} The absolute path written.
		 */
		async function put(file, source) {
			const target = path.join(dir, file);
			await fs.mkdir(path.dirname(target), { recursive: true });
			await fs.writeFile(target, source);
			return target;
		}

		/**
		 * Start an instance over the base folder, the api collision mode being the one the row adds with.
		 * @param {string} collision - The instance's api collision mode.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		async function start(collision) {
			return slothlet({
				base,
				mode,
				silent: true,
				api: { collision: { mode: { initial: "merge", api: collision } }, mutations: { add: true, remove: true, reload: true } }
			});
		}

		/**
		 * Mount a file at a path as the module of an id.
		 * @param {string} apiPath - Where.
		 * @param {string} file - The file.
		 * @param {string} id - The module's id.
		 * @param {string} collision - The collision mode.
		 * @returns {Promise<void>}
		 */
		async function add(apiPath, file, id, collision) {
			await api.slothlet.api.add(apiPath, file, { id, collision: { mode: collision } });
		}

		it("a module reload gives a merge that lost no place among three modules", async () => {
			await put("base/h/three.mjs", 'export default { plain: "b" };\n');
			const x = await put("x/three.mjs", 'export default { plain: "x" };\n');
			const y = await put("y/three.mjs", 'export default { plain: "y" };\n');
			api = await start("merge");
			await api.h.three;
			await add("h.three", x, "x", "merge");
			await add("h.three", y, "y", "merge");
			await api.slothlet.api.reload("x");
			await api.slothlet.api.remove("y");
			expect(api.h.three.plain).toBe("b");
		});

		it("removing a module a skip never placed leaves the base's function", async () => {
			await put("base/h/skipped.mjs", 'export default function skipped() { return "base-fn"; }\n');
			const x = await put("x/skipped.mjs", 'export default { plain: 2, get g() { return "xg"; } };\n');
			api = await start("skip");
			await api.h.skipped;
			await add("h.skipped", x, "x", "skip");
			await api.slothlet.api.remove("x");
			expect(await api.h.skipped()).toBe("base-fn");
		});

		it("removing a module a merge never placed leaves the base's string", async () => {
			await put("base/h/word.mjs", 'export default "bword";\n');
			const x = await put("x/word.mjs", 'export default { plain: 2, get g() { return "xg"; } };\n');
			api = await start("merge");
			await add("h.word", x, "x", "merge");
			await api.slothlet.api.remove("x");
			expect(String(api.h.word)).toBe("bword");
		});

		it("a scoped removal gives the base's array and null back as they are", async () => {
			await put("base/h/kinds.mjs", 'export default { plain: 1, list: ["b", 1], none: null };\n');
			const x = await put("x/kinds.mjs", 'export default { plain: 2, list: "xl", none: "xn" };\n');
			api = await start("replace");
			await api.h.kinds;
			await add("h.kinds", x, "x", "replace");
			await api.slothlet.api.remove("h.kinds", "x");
			expect(Array.isArray(api.h.kinds.list)).toBe(true);
			expect([...api.h.kinds.list]).toEqual(["b", 1]);
			expect(api.h.kinds.none).toBeNull();
		});

		it("a removal runs no getter, of the base's or of the removed module's", async () => {
			globalThis.__slothlet2186runs = 0;
			await put("base/h/quiet.mjs", 'export default { plain: 1, get k() { globalThis.__slothlet2186runs++; return "bk"; } };\n');
			const x = await put(
				"x/quiet.mjs",
				'export default { plain: 2, k() { return "xk"; }, get own() { globalThis.__slothlet2186runs++; return "xo"; } };\n'
			);
			api = await start("replace");
			await api.h.quiet;
			await add("h.quiet", x, "x", "replace");
			globalThis.__slothlet2186runs = 0;
			await api.slothlet.api.remove("x");
			expect(globalThis.__slothlet2186runs).toBe(0);
			expect(api.h.quiet.k).toBe("bk");
		});

		it("a scoped removal after a module's member became a getter leaves none of its members on the base's function", async () => {
			await put("base/h/fnk.mjs", 'export default { plain: "b", k() { return "bfn"; } };\n');
			const x = await put("x/fnk.mjs", 'export default { plain: "x", k: { s: "x" } };\n');
			api = await start("replace");
			await api.h.fnk;
			await add("h.fnk", x, "x", "replace");
			await put("x/fnk.mjs", 'export default { plain: "x", get k() { return "xget"; } };\n');
			await api.slothlet.api.reload("x");
			await api.slothlet.api.remove("h.fnk", "x");
			expect(await api.h.fnk.k()).toBe("bfn");
			expect(api.h.fnk.k.s).toBeUndefined();
		});
	});
}

for (const mode of ["eager", "lazy"]) {
	describe(`a removal announces an accessor without running it (${mode})`, () => {
		const dir = path.join(testDir, `event-${mode}`);
		const base = path.join(dir, "base");
		let api;

		beforeAll(async () => {
			await fs.mkdir(path.join(base, "h"), { recursive: true });
			await fs.mkdir(path.join(dir, "x"), { recursive: true });
			await fs.writeFile(
				path.join(base, "h", "t.mjs"),
				'export default { plain: 1, get g() { globalThis.__slothlet2186event++; return "bg"; } };\n'
			);
			await fs.writeFile(
				path.join(dir, "x", "t.mjs"),
				'export default { plain: 2, get own() { globalThis.__slothlet2186event++; return "xo"; } };\n'
			);
		});

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
			delete globalThis.__slothlet2186event;
		});

		/**
		 * Start an instance and collect the removal events of one path.
		 * @param {string} at - The dotted path listened for.
		 * @returns {Promise<object[]>} The events heard, filled as removals run.
		 */
		async function start(at) {
			globalThis.__slothlet2186event = 0;
			api = await slothlet({ base, mode, silent: true, api: { mutations: { add: true, remove: true } } });
			await api.h.t;
			const events = [];
			api.slothlet.lifecycle.on("impl:removed", (data) => {
				if (data.path.join(".") === at) events.push(data);
			});
			return events;
		}

		it("a removal of the accessor's path sends one event, with the path's module", async () => {
			const events = await start("h.t.g");
			const [owner] = await api.slothlet.owner.get("h.t.g");
			globalThis.__slothlet2186event = 0;
			await api.slothlet.api.remove("h.t.g");
			expect(events.length).toBe(1);
			expect(events[0].path).toEqual(["h", "t", "g"]);
			expect(events[0].module).toBe(owner);
			expect(events[0].impl).toBeUndefined();
			expect(events[0].file).toBe(path.join(base, "h", "t.mjs"));
			expect(events[0].folder).toBeDefined();
			expect(globalThis.__slothlet2186event).toBe(0);
		});

		it("a removal of the module that added the accessor sends it for that path", async () => {
			const events = await start("h.t.own");
			await api.slothlet.api.add("h.t", path.join(dir, "x", "t.mjs"), { id: "x" });
			globalThis.__slothlet2186event = 0;
			await api.slothlet.api.remove("x");
			expect(events.length).toBe(1);
			expect(events[0].module).toBe("x");
			expect(events[0].folder).toBe(path.join(dir, "x"));
			expect(events[0].impl).toBeUndefined();
			expect(globalThis.__slothlet2186event).toBe(0);
		});
	});
}
