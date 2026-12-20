/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/top-level-self-reload-in-run.test.vitest.mjs
 *	@Date: 2026-12-19T17:55:04-08:00 (1797731704)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:17:44-08:00 (1797754664)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file's top level reads no `self` when it loads inside a flow the host opened (#1696): a reload started
 * inside `api.slothlet.context.run()` (of the whole instance or of the file's path), and a lazy file's first load made
 * inside one, refuse the top level as a load outside a run does. Every way the top level can touch `self` is refused:
 * a read, `in`, its keys, a member's description, a write, a callback it hands a leaf to call (which runs as the top
 * level, #717), a microtask it queues and code after a top-level `await`. A closure the file hands out, called once the
 * file has loaded, is the file's own code and reads `self` in full: a member, `in`, its keys and the member's
 * description (#1762).
 *
 * A helper file's top level is refused the same way, whenever it evaluates: on the first load, on a full reload, a reload
 * of a path or by module id (inside `run()` too), and when a leaf first imports or requires it during a call after every
 * load has ended. What that top level queues or hands a leaf, run before it ends, is refused too. The helper's exported
 * functions, called by a leaf later, read that leaf's `self`.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S") and `viaself.mjs` (`run(fn)` calls
 * `fn`). A module mounted at `mnt` holds `q/w.mjs`, whose top level records one answer per probe and keeps a closure on
 * `globalThis` that answers the same probes when called. A refusal is recorded as "refused"; any other error by its
 * code. Rows run on both runtimes, eager and lazy, with the permission system off and on. Every step is awaited; no
 * timers.
 *
 * The helper blocks write CommonJS helpers (`h/*.cjs`) a CommonJS leaf requires, an ES module leaf requires through
 * `createRequire()`, a mounted module's leaf requires, and leaves require during a call; each helper's top level records
 * what it read of `self`. The ES module helpers run in a Node process of their own, where slothlet's Node loader hooks
 * load them (vitest's module runner loads files without them); the helper a leaf imports during a call awaits a gate
 * that opens once the timer, immediate, tick and microtask it queued have run.
 *
 * The last blocks run in a Node process of their own too: helpers a leaf first imports or requires during a call reach
 * `self` from their top level through `Function`, a direct `eval` and a script `vm` compiles under the file's URL,
 * through a helper that has evaluated at the bottom of a deep recursion, by importing the specifier that ends their
 * record (found in their own source asked of the loader again, or kept by a hook the leaf registered first), after an
 * `await` a full reload ran under, and in CommonJS by setting `module.loaded` or taking their module out of Node's cache.
 * Every one is refused. With the permission system on, their top levels are refused a heap snapshot,
 * `v8.queryObjects()` and `v8.setFlagsFromString()` (`node:v8`), loader hooks and `Module#_compile` (`node:module`), by
 * every route to the builtin: an import (of its namespace, its default or its named exports, with the `node:` prefix or
 * without it), createRequire, `process.getBuiltinModule`, a dynamic import, a CommonJS require and `Reflect.apply`.
 * Refused V8's flags, a top level cannot compile V8's runtime calls to read its own source. A top level that throws (at
 * once, after an `await`, in CommonJS, or an api file's whose import fails to link) leaves nothing counted, and so does
 * a second copy of slothlet's loader hooks registered before or after the instance.
 * @module tests/vitests/suites/context/top-level-self-reload-in-run
 */

import path from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "top-level-self-reload-in-run");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletTopLevelInRunLog";
const HELD = "__slothletTopLevelInRunHeld";
const HOST = "__slothletTopLevelInRunHost";
const MOUNT2 = path.join(ROOT, "mnt2");
const GMOUNT = path.join(ROOT, "gmnt");
const GATE = "__slothletTopLevelInRunGate";
const FIRE = "__slothletTopLevelInRunFire";
const GLOG = "__slothletTopLevelInRunGateLog";

// The top level queues a timer, an immediate and a tick, then awaits a gate the test opens once all three have fired:
// each fires while the file is still loading.
const GATED = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`const answer = (error) => (error?.code === "CONTEXT_NOT_ACTIVE_SELF" ? "refused" : (error?.code ?? String(error)));`,
	`const probe = () => {`,
	`\ttry {`,
	`\t\treturn self.secret.get();`,
	`\t} catch (error) {`,
	`\t\treturn answer(error);`,
	`\t}`,
	`};`,
	`const record = {};`,
	`const fire = (kind) => {`,
	`\trecord[kind] = probe();`,
	`\tglobalThis.${FIRE}(kind);`,
	`};`,
	`setTimeout(() => fire("timer"), 0);`,
	`setImmediate(() => fire("immediate"));`,
	`process.nextTick(() => fire("tick"));`,
	`await globalThis.${GATE};`,
	`globalThis.${GLOG}.push(record);`,
	`export function f() {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

const VIASELF = [`export function run(fn) {`, `\treturn fn();`, `}`, ``].join("\n");

const W = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`const answer = (error) => (error?.code === "CONTEXT_NOT_ACTIVE_SELF" ? "refused" : (error?.code ?? String(error)));`,
	`const probe = (fn) => {`,
	`\ttry {`,
	`\t\treturn fn();`,
	`\t} catch (error) {`,
	`\t\treturn answer(error);`,
	`\t}`,
	`};`,
	`const record = {};`,
	`record.get = probe(() => self.secret.get());`,
	`record.has = probe(() => "secret" in self);`,
	`record.keys = probe(() => Reflect.ownKeys(self).length);`,
	`record.describe = probe(() => Object.getOwnPropertyDescriptor(self, "secret") === undefined ? "none" : "described");`,
	`record.write = probe(() => {`,
	`\tself.topLevelWrite = 1;`,
	`\treturn "written";`,
	`});`,
	`record.callback = "not run";`,
	`try {`,
	`\tawait globalThis.${HOST}.viaself.run(() => {`,
	`\t\trecord.callback = probe(() => self.secret.get());`,
	`\t});`,
	`} catch {}`,
	`record.microtask = await new Promise((resolve) => queueMicrotask(() => resolve(probe(() => self.secret.get()))));`,
	`await null;`,
	`record.afterAwait = probe(() => self.secret.get());`,
	`globalThis.${LOG}.push(record);`,
	`globalThis.${HELD} = () => ({`,
	`\tget: probe(() => self.secret.get()),`,
	`\thas: probe(() => "secret" in self),`,
	`\tkeys: probe(() => Reflect.ownKeys(self).includes("secret")),`,
	`\tdescribe: probe(() => (Object.getOwnPropertyDescriptor(self, "secret") === undefined ? "none" : "described"))`,
	`});`,
	`export function f() {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

const REFUSED = {
	get: "refused",
	has: false,
	keys: 0,
	describe: "none",
	write: "refused",
	callback: "refused",
	microtask: "refused",
	afterAwait: "refused"
};

const HELD_ANSWER = { get: "S", has: true, keys: true, describe: "described" };

const PERMISSIONS = [
	{ name: "off", permissions: { mode: "off" } },
	{ name: "on", permissions: { mode: "on", rules: [] } }
];

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const entry of PERMISSIONS) rows.push({ runtime, mode, ...entry });
	}
}

describe.each(rows)(
	"a file's top level loaded inside a host run > $runtime / $mode / permissions $name",
	({ runtime, mode, permissions }) => {
		let api;

		// #1716: on the async runtime with the permission system on, the top level's own leaf call is refused before the
		// leaf runs, so the callback it hands the leaf may never run there.
		const callbackMayNotRun = runtime === "async" && permissions.mode === "on";

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(BASE, "viaself.mjs"), VIASELF);
			writeFileSync(FILE, W);
			mkdirSync(path.join(MOUNT2, "q"), { recursive: true });
			writeFileSync(path.join(MOUNT2, "q", "w.mjs"), W);
			mkdirSync(path.join(GMOUNT, "q"), { recursive: true });
			writeFileSync(path.join(GMOUNT, "q", "t.mjs"), GATED);
			globalThis[LOG] = [];
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[HOST];
			delete globalThis[HELD];
			delete globalThis[LOG];
			delete globalThis[GATE];
			delete globalThis[FIRE];
			delete globalThis[GLOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		/**
		 * Builds the instance and mounts the module, loading the file outside any run unless told not to.
		 * @param {boolean} [load=true] - Whether to load the file now.
		 * @returns {Promise<void>}
		 */
		async function build(load = true) {
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions });
			globalThis[HOST] = api;
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			if (load) expect(await api.mnt.q.w.f()).toBe(true);
		}

		/**
		 * Checks every evaluation the log saw was refused everywhere, then the closure the last one kept.
		 * @param {number} evaluations - How many evaluations the log must hold at least.
		 * @returns {void}
		 */
		function expectRefusedThenHeld(evaluations) {
			expect(globalThis[LOG].length).toBeGreaterThanOrEqual(evaluations);
			for (const record of globalThis[LOG]) {
				if (callbackMayNotRun && record.callback === "not run") expect({ ...record, callback: "refused" }).toEqual(REFUSED);
				else expect(record).toEqual(REFUSED);
			}
			expect(globalThis[HELD]()).toEqual(HELD_ANSWER);
		}

		it("is refused on the first load, and the closure it kept reads self after the load", async () => {
			await build();
			expectRefusedThenHeld(1);
		});

		it("is refused on a full reload, and the closure reads self after it", async () => {
			await build();
			await api.slothlet.reload();
			expect(await api.mnt.q.w.f()).toBe(true);
			expectRefusedThenHeld(2);
		});

		it("is refused on a full reload started inside run(), and the closure reads self after it", async () => {
			await build();
			await api.slothlet.context.run({ user: "u" }, async () => {
				await api.slothlet.reload();
				expect(await api.mnt.q.w.f()).toBe(true);
			});
			expectRefusedThenHeld(2);
		});

		it("is refused on a reload of its path started inside run(), and the closure reads self after it", async () => {
			await build();
			await api.slothlet.context.run({ user: "u" }, async () => {
				await api.slothlet.api.reload("mnt.q.w");
				expect(await api.mnt.q.w.f()).toBe(true);
			});
			expectRefusedThenHeld(2);
		});

		it("is refused on a full reload, and the closure reads self when the host calls it inside run()", async () => {
			await build();
			await api.slothlet.reload();
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(await api.slothlet.context.run({ user: "u" }, async () => globalThis[HELD]())).toEqual(HELD_ANSWER);
			expectRefusedThenHeld(2);
		});

		it("is refused on a first load made inside run(), and the closure reads self after it", async () => {
			await build(false);
			await api.slothlet.context.run({ user: "u" }, async () => {
				expect(await api.mnt.q.w.f()).toBe(true);
			});
			expectRefusedThenHeld(1);
		});

		for (const isolation of ["full", "partial"]) {
			it(`is refused on a reload and a first load inside scope() with ${isolation} isolation, and the closure reads self after`, async () => {
				await build();
				await api.slothlet.context.scope({
					context: { user: "u" },
					isolation,
					fn: async () => {
						await api.slothlet.reload();
						expect(await api.mnt.q.w.f()).toBe(true);
					}
				});
				expectRefusedThenHeld(2);
			});

			it(`is refused on a first load made inside scope() with ${isolation} isolation`, async () => {
				await build(false);
				await api.slothlet.context.scope({
					context: { user: "u" },
					isolation,
					fn: async () => {
						expect(await api.mnt.q.w.f()).toBe(true);
					}
				});
				expectRefusedThenHeld(1);
			});
		}

		it("is refused on a reload by module id, and the closure reads self after it", async () => {
			await build();
			await api.slothlet.api.reload("mnt-mod");
			expect(await api.mnt.q.w.f()).toBe(true);
			expectRefusedThenHeld(2);
		});

		it("is refused on a reload by module id started inside run()", async () => {
			await build();
			await api.slothlet.context.run({ user: "u" }, async () => {
				await api.slothlet.api.reload("mnt-mod");
				expect(await api.mnt.q.w.f()).toBe(true);
			});
			expectRefusedThenHeld(2);
		});

		it("is refused when a new module is added, and on a reload of that module", async () => {
			await build();
			await api.slothlet.api.add("mnt2", MOUNT2, { id: "mnt2-mod" });
			expect(await api.mnt2.q.w.f()).toBe(true);
			expectRefusedThenHeld(2);
			await api.slothlet.api.reload("mnt2-mod");
			expect(await api.mnt2.q.w.f()).toBe(true);
			expectRefusedThenHeld(3);
		});

		it("is refused on a module added inside run(), and on a reload of it inside run()", async () => {
			await build();
			await api.slothlet.context.run({ user: "u" }, async () => {
				await api.slothlet.api.add("mnt2", MOUNT2, { id: "mnt2-mod" });
				expect(await api.mnt2.q.w.f()).toBe(true);
				await api.slothlet.api.reload("mnt2-mod");
				expect(await api.mnt2.q.w.f()).toBe(true);
				// The module belongs to the run: its closure answers inside it.
				expect(globalThis[HELD]()).toEqual(HELD_ANSWER);
			});
			expect(globalThis[LOG].length).toBeGreaterThanOrEqual(3);
			for (const record of globalThis[LOG]) {
				if (callbackMayNotRun && record.callback === "not run") expect({ ...record, callback: "refused" }).toEqual(REFUSED);
				else expect(record).toEqual(REFUSED);
			}
		});

		for (const where of ["outside a run", "inside run()", "inside scope()"]) {
			it(`refuses a timer, an immediate and a tick the top level queued that fire before the load ends, ${where}`, async () => {
				await build(false);
				globalThis[GLOG] = [];
				const seen = new Set();
				let fired;
				const allFired = new Promise((resolve) => {
					fired = resolve;
				});
				let release;
				globalThis[GATE] = new Promise((resolve) => {
					release = resolve;
				});
				globalThis[FIRE] = (kind) => {
					seen.add(kind);
					if (seen.size === 3) fired();
				};
				const load = async () => {
					await api.slothlet.api.add("gmnt", GMOUNT, { id: "gmnt-mod" });
					if (mode === "lazy") await api.gmnt.q.t.f();
				};
				let loading;
				if (where === "inside run()") loading = api.slothlet.context.run({ user: "u" }, load);
				else if (where === "inside scope()") loading = api.slothlet.context.scope({ context: { user: "u" }, fn: load });
				else loading = load();
				await allFired;
				release();
				await loading;
				expect(globalThis[GLOG]).toEqual([{ timer: "refused", immediate: "refused", tick: "refused" }]);
			});
		}
	}
);

// A helper's top level records what it read of `self`; its exported `read()` returns `self.secret.get()` for the leaf
// that calls it. `NAME` is replaced with the helper's own name.
const HELPER_PROBE = [
	`const answer = (error) => (error?.code === "CONTEXT_NOT_ACTIVE_SELF" ? "refused" : (error?.code ?? String(error)));`,
	`const probe = (fn) => {`,
	`\ttry {`,
	`\t\treturn fn();`,
	`\t} catch (error) {`,
	`\t\treturn answer(error);`,
	`\t}`,
	`};`,
	`const record = { file: "NAME" };`,
	`record.get = probe(() => self.secret.get());`,
	`record.has = probe(() => "secret" in self);`,
	`record.keys = probe(() => Reflect.ownKeys(self).length);`,
	`record.write = probe(() => {`,
	`\tself.topLevelWrite = 1;`,
	`\treturn "written";`,
	`});`
];

const CJS_HELPER = (name) =>
	[
		`const { self } = require("@cldmv/slothlet/runtime");`,
		...HELPER_PROBE,
		`globalThis.__slothletHelperTopLevelLog.push(record);`,
		`module.exports = {`,
		`\tread() {`,
		`\t\treturn self.secret.get();`,
		`\t}`,
		`};`,
		``
	]
		.join("\n")
		.replace("NAME", name);

const ESM_HELPER = (name) =>
	[
		`import { self } from "@cldmv/slothlet/runtime";`,
		...HELPER_PROBE,
		`globalThis.__slothletHelperTopLevelLog.push(record);`,
		`export function read() {`,
		`\treturn self.secret.get();`,
		`}`,
		``
	]
		.join("\n")
		.replace("NAME", name);

const HELPER_REFUSED = { get: "refused", has: false, keys: 0, write: "refused" };
const HLOG = "__slothletHelperTopLevelLog";

const HELPER_ROWS = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const entry of PERMISSIONS) HELPER_ROWS.push({ runtime, mode, ...entry });
	}
}

let helperRoot = 0;

describe.each(HELPER_ROWS)(
	"a CommonJS helper's top level, whenever it evaluates > $runtime / $mode / permissions $name",
	({ runtime, mode, permissions }) => {
		let api;
		let root;

		beforeEach(() => {
			// A root of its own per row: a helper a leaf requires during a call is kept in Node's own module cache.
			root = path.join(process.cwd(), "tmp", "top-level-self-cjs-helper", `${process.pid}-${helperRoot++}`);
			rmSync(root, { recursive: true, force: true });
			const base = path.join(root, "api");
			mkdirSync(base, { recursive: true });
			mkdirSync(path.join(root, "h"), { recursive: true });
			mkdirSync(path.join(root, "mnt"), { recursive: true });
			writeFileSync(path.join(base, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			// A CommonJS leaf requiring a CommonJS helper, and an ES module leaf requiring one through createRequire.
			writeFileSync(
				path.join(base, "c.cjs"),
				`const sib = require("../h/sib.cjs");\nmodule.exports = {\n\tread() {\n\t\treturn sib.read();\n\t}\n};\n`
			);
			writeFileSync(
				path.join(base, "e.mjs"),
				`import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);\nconst cr = require("../h/cr.cjs");\nexport function read() {\n\treturn cr.read();\n}\n`
			);
			// Leaves that first require a helper during a call.
			writeFileSync(
				path.join(base, "latec.cjs"),
				`module.exports = {\n\treq() {\n\t\treturn require("../h/late-c.cjs").read();\n\t}\n};\n`
			);
			writeFileSync(
				path.join(base, "latee.mjs"),
				`import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);\nexport function req() {\n\treturn require("../h/late-e.cjs").read();\n}\n`
			);
			// A CommonJS leaf that first requires an ES module helper during a call.
			writeFileSync(
				path.join(base, "latem.cjs"),
				`module.exports = {\n\treq() {\n\t\treturn require("../h/late-m.mjs").read();\n\t}\n};\n`
			);
			writeFileSync(path.join(root, "h", "late-m.mjs"), ESM_HELPER("late-m"));
			// A mounted module's CommonJS leaf with a helper of its own.
			writeFileSync(
				path.join(root, "mnt", "mc.cjs"),
				`const msib = require("../h/msib.cjs");\nmodule.exports = {\n\tread() {\n\t\treturn msib.read();\n\t}\n};\n`
			);
			for (const name of ["sib", "cr", "late-c", "late-e", "msib"]) writeFileSync(path.join(root, "h", `${name}.cjs`), CJS_HELPER(name));
			globalThis[HLOG] = [];
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[HLOG];
			rmSync(root, { recursive: true, force: true });
		});

		/**
		 * Builds the instance, mounts the module and calls every leaf that requires a helper as it loads.
		 * @returns {Promise<void>}
		 */
		async function build() {
			api = await slothlet({ base: path.join(root, "api"), runtime, mode, silent: true, permissions });
			await api.slothlet.api.add("mnt", path.join(root, "mnt"), { id: "mnt-mod" });
			await expectLeavesRead();
		}

		/**
		 * Calls every leaf that reads `self` through a helper: each reads its own.
		 * @returns {Promise<void>}
		 */
		async function expectLeavesRead() {
			expect(await api.c.read()).toBe("S");
			expect(await api.e.read()).toBe("S");
			expect(await api.mnt.mc.read()).toBe("S");
		}

		/**
		 * Checks each named helper's top level evaluated at least as often as asked, and was refused every time.
		 * @param {Record<string, number>} counts - The least number of evaluations per helper.
		 * @returns {void}
		 */
		function expectRefused(counts) {
			for (const [file, least] of Object.entries(counts)) {
				const records = globalThis[HLOG].filter((record) => record.file === file);
				expect(records.length, file).toBeGreaterThanOrEqual(least);
			}
			for (const { file, ...record } of globalThis[HLOG]) expect(record, file).toEqual(HELPER_REFUSED);
		}

		it("is refused on the first load, and the leaf calling it reads its own self", async () => {
			await build();
			expectRefused({ sib: 1, cr: 1, msib: 1 });
		});

		it("is refused on a full reload, and the leaf calling it reads its own self after it", async () => {
			await build();
			await api.slothlet.reload();
			await expectLeavesRead();
			// Under vitest's module runner an ES module leaf's createRequire() is Node's own, which keeps its first copy.
			expectRefused({ sib: 2, cr: 1, msib: 2 });
		});

		it("is refused on a reload of the leaves' paths, and the leaf reads its own self after it", async () => {
			await build();
			await api.slothlet.api.reload("c");
			await api.slothlet.api.reload("e");
			await api.slothlet.api.reload("mnt.mc");
			await expectLeavesRead();
			expectRefused({ sib: 1, cr: 1, msib: 1 });
		});

		it("is refused on a reload by module id, and the leaf reads its own self after it", async () => {
			await build();
			await api.slothlet.api.reload("mnt-mod");
			await expectLeavesRead();
			expectRefused({ sib: 1, cr: 1, msib: 1 });
		});

		for (const step of [
			// A full reload inside run() builds the run's own tree from the helper copies already evaluated: whatever copy
			// it evaluates is refused.
			{ name: "a full reload", run: (host) => host.slothlet.reload(), counts: { sib: 1, cr: 1, msib: 1 } },
			{ name: "a reload of a leaf's path", run: (host) => host.slothlet.api.reload("c"), counts: { sib: 1, cr: 1, msib: 1 } },
			{ name: "a reload by module id", run: (host) => host.slothlet.api.reload("mnt-mod"), counts: { sib: 1, cr: 1, msib: 1 } }
		]) {
			it(`is refused on ${step.name} started inside run(), and the leaf reads its own self after it`, async () => {
				await build();
				await api.slothlet.context.run({ user: "u" }, async () => {
					await step.run(api);
					await expectLeavesRead();
				});
				await expectLeavesRead();
				expectRefused(step.counts);
			});
		}

		it("is refused when a leaf first requires it, or an ES module helper, during a call, and the leaf reads its own self through it", async () => {
			await build();
			expect(await api.latec.req()).toBe("S");
			expect(await api.latee.req()).toBe("S");
			expect(await api.latem.req()).toBe("S");
			expect(await api.latec.req()).toBe("S");
			expect(await api.latee.req()).toBe("S");
			expect(await api.latem.req()).toBe("S");
			expectRefused({ sib: 1, cr: 1, msib: 1, "late-c": 1, "late-e": 1, "late-m": 1 });
			expect(globalThis[HLOG].filter((record) => record.file === "late-c")).toHaveLength(1);
		});

		it("is refused when a leaf first requires it, or an ES module helper, during a call inside run()", async () => {
			await build();
			await api.slothlet.context.run({ user: "u" }, async () => {
				expect(await api.latec.req()).toBe("S");
				expect(await api.latee.req()).toBe("S");
				expect(await api.latem.req()).toBe("S");
			});
			expectRefused({ "late-c": 1, "late-e": 1, "late-m": 1 });
		});
	}
);

// The ES module helpers run in a Node process of their own: slothlet's Node loader hooks tell when an ES module's top
// level ends, and vitest's module runner loads files without them.
const ESM_CHILD_ROOT = path.join(process.cwd(), "tmp", "top-level-self-esm-helper-child");

const ESM_CHILD = String.raw`
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
const [root, runtime, mode, permissions, probeLines] = JSON.parse(process.argv[1]);
const BASE = path.join(root, "api");
rmSync(root, { recursive: true, force: true });
mkdirSync(BASE, { recursive: true });
mkdirSync(path.join(root, "h"), { recursive: true });
const SELF = 'import { self } from "@cldmv/slothlet/runtime";';
const probe = (name) => probeLines.replace("NAME", name);
writeFileSync(path.join(BASE, "secret.mjs"), 'export function get() {\n\treturn "S";\n}\n');
writeFileSync(path.join(BASE, "viaself.mjs"), "export function run(fn) {\n\treturn fn();\n}\n");
writeFileSync(path.join(BASE, "m.mjs"), 'import { read as helperRead } from "../h/esm.mjs";\nexport function read() {\n\treturn helperRead();\n}\n');
writeFileSync(path.join(root, "h", "esm.mjs"), [SELF, probe("esm"), "globalThis.__log.push(record);", "export function read() {", "\treturn self.secret.get();", "}", ""].join("\n"));
// An ES module leaf requiring a CommonJS helper through createRequire.
writeFileSync(
	path.join(BASE, "e.mjs"),
	['import { createRequire } from "node:module";', "const require = createRequire(import.meta.url);", 'const cr = require("../h/cr.cjs");', "export function read() {", "\treturn cr.read();", "}", ""].join("\n")
);
writeFileSync(
	path.join(root, "h", "cr.cjs"),
	['const { self } = require("@cldmv/slothlet/runtime");', probe("cr"), "globalThis.__log.push(record);", "module.exports = {", "\tread() {", "\t\treturn self.secret.get();", "\t}", "};", ""].join("\n")
);
writeFileSync(
	path.join(BASE, "late.mjs"),
	[
		'import { createRequire } from "node:module";',
		"const require = createRequire(import.meta.url);",
		"export async function imp() {",
		'\tconst helper = await import("../h/later.mjs");',
		"\treturn helper.read();",
		"}",
		"export function req() {",
		'\treturn require("../h/later.cjs").read();',
		"}",
		""
	].join("\n")
);
// The late helper's top level hands a leaf a closure, then queues a timer, an immediate, a tick and a microtask and
// awaits a gate that opens once all four have run: each runs while its top level is still evaluating.
writeFileSync(
	path.join(root, "h", "later.mjs"),
	[
		SELF,
		probe("later.mjs"),
		'record.callback = "not run";',
		"try {",
		"\tawait globalThis.__host.viaself.run(() => {",
		"\t\trecord.callback = probe(() => self.secret.get());",
		"\t});",
		"} catch {}",
		"const seen = new Set();",
		"let opened;",
		"const gate = new Promise((resolve) => (opened = resolve));",
		"const fire = (kind) => {",
		"\trecord[kind] = probe(() => self.secret.get());",
		"\tseen.add(kind);",
		"\tif (seen.size === 4) opened();",
		"};",
		'setTimeout(() => fire("timer"), 0);',
		'setImmediate(() => fire("immediate"));',
		'process.nextTick(() => fire("tick"));',
		'queueMicrotask(() => fire("microtask"));',
		"await gate;",
		"record.afterAwait = probe(() => self.secret.get());",
		"globalThis.__log.push(record);",
		"export function read() {",
		"\treturn self.secret.get();",
		"}",
		""
	].join("\n")
);
writeFileSync(
	path.join(root, "h", "later.cjs"),
	['const { self } = require("@cldmv/slothlet/runtime");', probe("later.cjs"), "globalThis.__log.push(record);", "module.exports = {", "\tread() {", "\t\treturn self.secret.get();", "\t}", "};", ""].join("\n")
);
const take = () => globalThis.__log.splice(0);
const call = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error);
	}
};
globalThis.__log = [];
const api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions });
globalThis.__host = api;
const result = {};
try {
	result.firstRead = await call(() => api.m.read());
	result.firstRequireRead = await call(() => api.e.read());
	result.first = take();
	await api.slothlet.reload();
	result.reloadRead = await call(() => api.m.read());
	result.reloadRequireRead = await call(() => api.e.read());
	result.reload = take();
	await api.slothlet.context.run({ user: "u" }, async () => {
		await api.slothlet.reload();
		result.runReloadRead = await call(() => api.m.read());
	});
	result.runReload = take();
	result.lateImport = await call(() => api.late.imp());
	result.lateImportAgain = await call(() => api.late.imp());
	result.lateRequire = await call(() => api.late.req());
	result.lateRequireAgain = await call(() => api.late.req());
	result.late = take();
} finally {
	await api.slothlet.shutdown();
	rmSync(root, { recursive: true, force: true });
}
process.stdout.write("RESULT " + JSON.stringify(result) + "\n");
`;

/**
 * Runs one row's steps in a Node process of its own.
 * @param {{ runtime: string, mode: string, name: string, permissions: object }} row - The row.
 * @returns {object} What each step answered.
 */
function runEsmChild({ runtime, mode, name, permissions }) {
	const root = path.join(ESM_CHILD_ROOT, `${process.pid}-${runtime}-${mode}-${name}`);
	const child = spawnSync(
		process.execPath,
		[
			"--conditions=slothlet-dev",
			"--input-type=module",
			"-e",
			ESM_CHILD,
			JSON.stringify([root, runtime, mode, permissions, HELPER_PROBE.join("\n")])
		],
		{ cwd: process.cwd(), encoding: "utf8", timeout: 120000 }
	);
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe.each(HELPER_ROWS)(
	"a helper's top level under Node's own loader, whenever it evaluates, in a process of its own > $runtime / $mode / permissions $name",
	(row) => {
		let result;

		beforeAll(() => {
			result = runEsmChild(row);
		});

		afterAll(() => {
			rmSync(ESM_CHILD_ROOT, { recursive: true, force: true });
		});

		/**
		 * Checks a step's records: at least as many as asked, each refused everywhere.
		 * @param {Array<object>} records - The records.
		 * @param {Record<string, number>} counts - The least number of evaluations per helper.
		 * @param {object} [extra={}] - The answers a record holds beyond the shared probes.
		 * @returns {void}
		 */
		function expectRefused(records, counts, extra = {}) {
			for (const [file, least] of Object.entries(counts)) {
				expect(records.filter((record) => record.file === file).length, file).toBeGreaterThanOrEqual(least);
			}
			for (const { file, ...record } of records)
				expect(record, file).toEqual(file === "later.mjs" ? { ...HELPER_REFUSED, ...extra } : HELPER_REFUSED);
		}

		it("is refused on the first load for an ES module helper and a CommonJS one an ES module leaf requires, and the leaf calling each reads its own self", () => {
			expect(result.firstRead).toBe("S");
			expect(result.firstRequireRead).toBe("S");
			expectRefused(result.first, { esm: 1, cr: 1 });
		});

		it("each is refused on a full reload, and on one started inside run(), and the leaf reads its own self after each", () => {
			expect(result.reloadRead).toBe("S");
			expect(result.reloadRequireRead).toBe("S");
			expectRefused(result.reload, { esm: 1, cr: 1 });
			// The reload inside run() builds the run's tree from the copy already evaluated: whatever it evaluates is refused.
			expect(result.runReloadRead).toBe("S");
			expectRefused(result.runReload, { esm: 0 });
		});

		it("is refused when a leaf first imports it during a call, with what its top level queued and handed a leaf, and the leaf reads its own self through it", () => {
			expect(result.lateImport).toBe("S");
			expect(result.lateImportAgain).toBe("S");
			expectRefused(
				result.late.filter((record) => record.file === "later.mjs"),
				{ "later.mjs": 1 },
				{
					callback: "refused",
					timer: "refused",
					immediate: "refused",
					tick: "refused",
					microtask: "refused",
					afterAwait: "refused"
				}
			);
		});

		it("is refused when a leaf first requires a CommonJS helper during a call, and the leaf reads its own self through it", () => {
			expect(result.lateRequire).toBe("S");
			expect(result.lateRequireAgain).toBe("S");
			expectRefused(
				result.late.filter((record) => record.file === "later.cjs"),
				{ "later.cjs": 1 }
			);
		});
	}
);

// A helper a leaf first imports during a call, after every load has ended, whose top level reaches `self` some other way:
// through code compiled from a string, through a stack deeper than a read first looks, by importing the specifier that
// tells slothlet its top level has ended, or by awaiting past a reload. A helper whose top level throws, or rejects after
// an `await`, leaves nothing behind. Each runs in a Node process of its own, under slothlet's Node loader hooks.
const LATE_CHILD_ROOT = path.join(process.cwd(), "tmp", "top-level-self-late-helper-child");

const LATE_CHILD = String.raw`
import path from "node:path";
import nodeModule from "node:module";
import { pathToFileURL } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import slothlet from "@cldmv/slothlet";
import { evaluationsInFlight, evaluationsRunning } from "#helpers/loads-in-flight";
const [root, runtime, mode, permissions, probeLines, copies] = JSON.parse(process.argv[1]);
const BASE = path.join(root, "api");
const H = path.join(root, "h");
rmSync(root, { recursive: true, force: true });
mkdirSync(BASE, { recursive: true });
mkdirSync(H, { recursive: true });
const SELF = 'import { self } from "@cldmv/slothlet/runtime";';
const probe = (name) => probeLines.replace("NAME", name);
const helper = (name, lines) => writeFileSync(path.join(H, name), [SELF, probe(name), ...lines, "globalThis.__log.push(record);", "export function read() {", "\treturn self.secret.get();", "}", ""].join("\n"));
writeFileSync(path.join(BASE, "secret.mjs"), 'export function get() {\n\treturn "S";\n}\n');
writeFileSync(
	path.join(BASE, "late.mjs"),
	[
		'import nodeModule, { createRequire } from "node:module";',
		"const require = createRequire(import.meta.url);",
		"export async function imp(name) {",
		'\tconst helper = await import("../h/" + name);',
		"\treturn helper.read();",
		"}",
		// Registers a load hook that keeps what the loader hands back for the next helper, then imports it.
		"export async function captured(name) {",
		"\tconst hooks = nodeModule.registerHooks({",
		"\t\tload(url, context, nextLoad) {",
		"\t\t\tconst result = nextLoad(url, context);",
		"\t\t\tconst ticket = new RegExp(\"slothlet-\" + \"evaluated:([0-9a-f-]{36})\").exec(String(result.source ?? \"\"))?.[1];",
		"\t\t\tif (url.includes(name) && ticket) globalThis.__captured = ticket;",
		"\t\t\treturn result;",
		"\t\t}",
		"\t});",
		"\ttry {",
		'\t\tconst helper = await import("../h/" + name);',
		"\t\treturn helper.read();",
		"\t} finally {",
		"\t\thooks.deregister();",
		"\t}",
		"}",
		"export async function bad(name) {",
		"\ttry {",
		'\t\tawait import("../h/" + name);',
		"\t} catch (error) {",
		'\t\treturn error?.message ?? "error";',
		"\t}",
		'\treturn "loaded";',
		"}",
		"export function req(name) {",
		'\treturn require("../h/" + name).read();',
		"}",
		"export function badReq(name) {",
		"\ttry {",
		'\t\trequire("../h/" + name);',
		"\t} catch (error) {",
		'\t\treturn error?.message ?? "error";',
		"\t}",
		'\treturn "loaded";',
		"}",
		""
	].join("\n")
);
// Code compiled from a string at the top level: Function, a direct eval, and a script vm compiles under the file's URL.
helper("compiled.mjs", [
	'import vm from "node:vm";',
	'record.fn = probe(() => new Function("s", "return s.secret.get()")(self));',
	'record.eval = probe(() => eval("self.secret.get()"));',
	"globalThis.__self = self;",
	'record.vm = probe(() => vm.runInThisContext("globalThis.__self.secret.get()", { filename: import.meta.url }));',
	"delete globalThis.__self;"
]);
// A helper that has evaluated, whose function the top level calls: it reads self at the bottom of a deep recursion.
writeFileSync(
	path.join(H, "deeplib.mjs"),
	[SELF, "export function readDeep(n) {", "\tif (n <= 0) return self.secret.get();", "\tconst value = readDeep(n - 1);", "\treturn value;", "}", ""].join("\n")
);
helper("deep.mjs", ['import { readDeep } from "./deeplib.mjs";', "record.deep5 = probe(() => readDeep(5));", "record.deep40 = probe(() => readDeep(40));", "record.deep200 = probe(() => readDeep(200));"]);
// The top level asks the loader for its own source again and imports the specifier it finds there.
helper("forge.mjs", [
	'import nodeModule from "node:module";',
	"let source = null;",
	"const hooks = nodeModule.registerHooks({",
	"\tload(url, context, nextLoad) {",
	'\t\tif (url.startsWith("data:") && source === null) source = String(nextLoad(import.meta.url, context).source ?? "");',
	"\t\treturn nextLoad(url, context);",
	"\t}",
	"});",
	'await import("data:text/javascript,export default 1");',
	"hooks.deregister();",
	'const ticket = new RegExp("slothlet-" + "evaluated:([0-9a-f-]{36})").exec(source ?? "")?.[1];',
	"record.source = typeof source;",
	"record.sawTicket = Boolean(ticket);",
	'if (ticket) await import("slothlet-evaluated:" + ticket);',
	"record.forged = probe(() => self.secret.get());"
]);
// The top level imports the specifier a hook registered before its load kept from what the loader handed back.
helper("forge2.mjs", [
	"const ticket = globalThis.__captured;",
	"delete globalThis.__captured;",
	"record.captured = typeof ticket;",
	'if (ticket) await import("slothlet-evaluated:" + ticket);',
	"record.forged = probe(() => self.secret.get());"
]);
// The top level waits at a gate the host opens after a full reload.
helper("gated.mjs", ["globalThis.__gate.entered();", "await globalThis.__gate.open;", "record.afterReload = probe(() => self.secret.get());"]);
// CommonJS helpers whose top level says it has loaded, or takes itself out of Node's module cache, before reading self,
// and one that throws.
const cjsHelper = (name, lines) =>
	writeFileSync(
		path.join(H, name),
		['const { self } = require("@cldmv/slothlet/runtime");', probe(name), ...lines, "globalThis.__log.push(record);", "module.exports = {", "\tread() {", "\t\treturn self.secret.get();", "\t}", "};", ""].join("\n")
	);
cjsHelper("marked.cjs", ["module.loaded = true;", "record.marked = probe(() => self.secret.get());"]);
cjsHelper("uncached.cjs", ["delete require.cache[__filename];", "record.uncached = probe(() => self.secret.get());"]);
writeFileSync(path.join(H, "throws.cjs"), ['require("@cldmv/slothlet/runtime");', 'throw new Error("thrown required");', ""].join("\n"));
writeFileSync(path.join(H, "throws.mjs"), [SELF, 'throw new Error("thrown");', ""].join("\n"));
writeFileSync(path.join(H, "throws-later.mjs"), [SELF, "await 0;", 'throw new Error("thrown later");', ""].join("\n"));
helper("copy.mjs", []);
// Helpers that reach for Node's module and v8 builtins from their top level: by an import (of its namespace, its default
// or its named exports, with the "node:" prefix or without it), through createRequire, process.getBuiltinModule or a
// dynamic import, by a CommonJS require, and through Reflect.apply. Each route is probed on its own.
const routeProbes = (v8, nodeModule, invoke = (host, key, args) => host + "." + key + "(" + args + ")") => {
	const heapFile = JSON.stringify(path.join(H, "heap.heapsnapshot"));
	const copyFile = JSON.stringify(path.join(H, "compiled-copy.cjs"));
	return [
		"record.snapshot = probe(() => {",
		"\tconst stream = " + invoke(v8, "getHeapSnapshot", "") + ";",
		"\tstream.destroy();",
		'\treturn "taken";',
		"});",
		"record.writeSnapshot = probe(() => (" + invoke(v8, "writeHeapSnapshot", heapFile) + ' ? "written" : "none"));',
		"record.nearLimit = probe(() => {",
		"\t" + invoke(v8, "setHeapSnapshotNearHeapLimit", "1") + ";",
		'\treturn "set";',
		"});",
		"record.query = probe(() => {",
		"\t" + invoke(v8, "queryObjects", 'Map, { format: "summary" }') + ";",
		'\treturn "queried";',
		"});",
		"record.flags = probe(() => {",
		"\t" + invoke(v8, "setFlagsFromString", '"--allow-natives-syntax"') + ";",
		'\treturn "set";',
		"});",
		"record.hooks = probe(() => {",
		"\t" + invoke(nodeModule, "registerHooks", "{}") + ".deregister();",
		'\treturn "registered";',
		"});",
		"record.register = probe(() => {",
		"\t" + invoke(nodeModule, "register", '"data:text/javascript,"') + ";",
		'\treturn "registered";',
		"});",
		"record.compile = probe(() => {",
		"\tconst ModuleClass = " + nodeModule + ".Module;",
		"\tconst copy = new ModuleClass(" + copyFile + ");",
		"\t" + invoke("copy", "_compile", '"module.exports = 1;", ' + copyFile) + ";",
		'\treturn "compiled";',
		"});"
	];
};
helper("routes-import.mjs", ['import * as v8 from "node:v8";', 'import * as nodeModule from "node:module";', ...routeProbes("v8", "nodeModule")]);
helper("routes-create.mjs", [
	'import { createRequire } from "node:module";',
	"const required = createRequire(import.meta.url);",
	...routeProbes('required("node:v8")', 'required("node:module")')
]);
cjsHelper("routes.cjs", routeProbes('require("node:v8")', 'require("node:module")'));
helper("routes-builtin.mjs", [
	'const v8 = process.getBuiltinModule("node:v8");',
	'const nodeModule = process.getBuiltinModule("node:module");',
	...routeProbes("v8", "nodeModule")
]);
helper("routes-dynamic.mjs", ['const v8 = await import("node:v8");', 'const nodeModule = await import("node:module");', ...routeProbes("v8", "nodeModule")]);
helper("routes-dynamic-default.mjs", [
	'const v8 = (await import("node:v8")).default;',
	'const nodeModule = (await import("node:module")).default;',
	...routeProbes("v8", "nodeModule")
]);
helper("routes-default.mjs", ['import v8 from "node:v8";', 'import nodeModule from "node:module";', ...routeProbes("v8", "nodeModule")]);
helper("routes-named.mjs", [
	'import { getHeapSnapshot, writeHeapSnapshot, setHeapSnapshotNearHeapLimit, queryObjects, setFlagsFromString } from "node:v8";',
	'import { registerHooks, register, Module } from "node:module";',
	"const nodeModule = { Module };",
	...routeProbes("v8", "nodeModule", (host, key, args) => (host === "copy" ? "copy." : "") + key + "(" + args + ")")
]);
helper("routes-bare.mjs", ['import * as v8 from "v8";', 'import * as nodeModule from "module";', ...routeProbes("v8", "nodeModule")]);
cjsHelper("routes-bare.cjs", routeProbes('require("v8")', 'require("module")'));
helper("routes-apply.mjs", [
	'import * as v8 from "node:v8";',
	'import * as nodeModule from "node:module";',
	...routeProbes("v8", "nodeModule", (host, key, args) => "Reflect.apply(" + host + "." + key + ", " + host + ", [" + args + "])")
]);
// The top level asks to compile V8's own runtime calls, then reads its own script's source with one: as slothlet
// loaded it, the statement that ends the file's record included.
helper("natives.mjs", [
	'import v8 from "node:v8";',
	"record.flags = probe(() => {",
	'\tv8.setFlagsFromString("--allow-natives-syntax");',
	'\treturn "set";',
	"});",
	"const target = () => 1;",
	"record.source = (() => {",
	"\ttry {",
	'\t\tconst text = eval("%FunctionGetScriptSource(target)");',
	'\t\treturn String(text).includes("slothlet-") ? "the loaded source" : typeof text;',
	"\t} catch (error) {",
	'\t\treturn error instanceof SyntaxError ? "syntax error" : (error?.code ?? String(error));',
	"\t}",
	"})();"
]);
// The top level calls v8's functions through references the host took before it built the instance.
helper("routes-cached.mjs", [
	"record.flags = probe(() => {",
	'\tglobalThis.__cachedV8.setFlagsFromString("--allow-natives-syntax");',
	'\treturn "set";',
	"});",
	"record.query = probe(() => {",
	'\tglobalThis.__cachedV8.queryObjects(Map, { format: "summary" });',
	'\treturn "queried";',
	"});"
]);
// Api files mounted later: one whose top level throws, one whose import of a builtin fails to link.
mkdirSync(path.join(root, "badthrow"), { recursive: true });
mkdirSync(path.join(root, "badlink"), { recursive: true });
writeFileSync(path.join(root, "badthrow", "leaf.mjs"), [SELF, 'throw new Error("leaf thrown");', "export function f() {", "\treturn true;", "}", ""].join("\n"));
writeFileSync(path.join(root, "badlink", "leaf.mjs"), ['import { missing } from "node:path";', "export function f() {", "\treturn missing;", "}", ""].join("\n"));
const call = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error);
	}
};
// How many files slothlet still counts as evaluating: none once every top level has ended.
const pending = () => (evaluationsRunning() ? evaluationsInFlight.count : 0);
const take = () => globalThis.__log.splice(0);
// A second copy of slothlet's loader hooks, registered on Node beside the first.
const secondCopy = async () => {
	const url = pathToFileURL(path.join(process.cwd(), "src/lib/helpers/instance-imports.mjs")).href + "?second-copy";
	const second = await import(url);
	if (second.installInstanceImportHooks(nodeModule, {}) !== true) throw new Error("second copy's hooks not registered");
};
globalThis.__log = [];
// References to v8's functions the host takes before it builds the instance.
const hostV8 = (await import("node:v8")).default;
globalThis.__cachedV8 = { setFlagsFromString: hostV8.setFlagsFromString, queryObjects: hostV8.queryObjects };
if (copies === "before") await secondCopy();
const api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions });
globalThis.__host = api;
const result = {};
try {
	if (copies === "after") await secondCopy();
	if (copies) {
		result.copyRead = await call(() => api.late.imp("copy.mjs"));
		result.copyAgain = await call(() => api.late.imp("copy.mjs"));
		result.copy = take();
		result.pendingAfterCopy = pending();
	} else {
		result.compiledRead = await call(() => api.late.imp("compiled.mjs"));
		result.compiled = take();
		result.deepRead = await call(() => api.late.imp("deep.mjs"));
		result.deep = take();
		result.forgeRead = await call(() => api.late.imp("forge.mjs"));
		result.forge = take();
		result.forge2Read = await call(() => api.late.captured("forge2.mjs"));
		result.forge2 = take();
		let entered;
		const held = new Promise((resolve) => (entered = resolve));
		let open;
		globalThis.__gate = { entered, open: new Promise((resolve) => (open = resolve)) };
		const gated = call(() => api.late.imp("gated.mjs"));
		await held;
		result.pendingDuringGate = pending();
		await api.slothlet.reload();
		open();
		await gated;
		result.gated = take();
		result.pendingBeforeBad = pending();
		result.thrown = await call(() => api.late.bad("throws.mjs"));
		result.pendingAfterThrow = pending();
		result.thrownLater = await call(() => api.late.bad("throws-later.mjs"));
		result.pendingAfterThrowLater = pending();
		result.markedRead = await call(() => api.late.req("marked.cjs"));
		result.uncachedRead = await call(() => api.late.req("uncached.cjs"));
		result.required = take();
		if (permissions?.mode === "on") {
			result.nativesRead = await call(() => api.late.imp("natives.mjs"));
			result.natives = take();
			result.routesImportRead = await call(() => api.late.imp("routes-import.mjs"));
			result.routesCreateRead = await call(() => api.late.imp("routes-create.mjs"));
			result.routesRequireRead = await call(() => api.late.req("routes.cjs"));
			result.routesBuiltinRead = await call(() => api.late.imp("routes-builtin.mjs"));
			result.routesDynamicRead = await call(() => api.late.imp("routes-dynamic.mjs"));
			result.routesDynamicDefaultRead = await call(() => api.late.imp("routes-dynamic-default.mjs"));
			result.routesDefaultRead = await call(() => api.late.imp("routes-default.mjs"));
			result.routesNamedRead = await call(() => api.late.imp("routes-named.mjs"));
			result.routesBareRead = await call(() => api.late.imp("routes-bare.mjs"));
			result.routesBareRequireRead = await call(() => api.late.req("routes-bare.cjs"));
			result.routesApplyRead = await call(() => api.late.imp("routes-apply.mjs"));
			result.routes = take();
			// Last, as a call the host's reference lets through would change the process for the steps after it.
			result.routesCachedRead = await call(() => api.late.imp("routes-cached.mjs"));
			result.routesCached = take();
		}
		result.thrownRequired = await call(() => api.late.badReq("throws.cjs"));
		result.pendingAfterThrowRequired = pending();
		// A lazy mount loads its file on first use: the call does, where an eager add already has.
		await call(() => api.slothlet.api.add("badthrow", path.join(root, "badthrow")));
		await call(() => api.badthrow.leaf.f());
		result.pendingAfterLeafThrow = pending();
		await call(() => api.slothlet.api.add("badlink", path.join(root, "badlink")));
		await call(() => api.badlink.leaf.f());
		result.pendingAfterLeafLink = pending();
	}
} finally {
	await api.slothlet.shutdown();
	rmSync(root, { recursive: true, force: true });
}
process.stdout.write("RESULT " + JSON.stringify(result) + "\n");
`;

/**
 * Runs one row's late-helper steps in a Node process of its own.
 * @param {{ runtime: string, mode: string, name: string, permissions: object }} row - The row.
 * @param {"before"|"after"|""} [copies=""] - Register a second copy of slothlet's loader hooks before the instance is
 *   built, after it, or not at all.
 * @returns {object} What each step answered.
 */
function runLateChild({ runtime, mode, name, permissions }, copies = "") {
	const root = path.join(LATE_CHILD_ROOT, `${process.pid}-${runtime}-${mode}-${name}-${copies || "one"}`);
	const child = spawnSync(
		process.execPath,
		[
			"--conditions=slothlet-dev",
			"--input-type=module",
			"-e",
			LATE_CHILD,
			JSON.stringify([root, runtime, mode, permissions, HELPER_PROBE.join("\n"), copies])
		],
		{ cwd: process.cwd(), encoding: "utf8", timeout: 120000 }
	);
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe.each(HELPER_ROWS)(
	"a helper a leaf first imports during a call reaches no self from its top level, in a process of its own > $runtime / $mode / permissions $name",
	(row) => {
		let result;

		beforeAll(() => {
			result = runLateChild(row);
		});

		afterAll(() => {
			rmSync(LATE_CHILD_ROOT, { recursive: true, force: true });
		});

		// With the permission system on, module code is refused Function and vm as capabilities before either runs.
		const compiler = row.permissions.mode === "on" ? "PERMISSION_CAPABILITY_REFUSED" : "refused";

		it("is refused through code compiled from a string: Function, a direct eval and a script vm compiles under its URL", () => {
			expect(result.compiledRead).toBe("S");
			expect(result.compiled).toEqual([{ file: "compiled.mjs", ...HELPER_REFUSED, fn: compiler, eval: "refused", vm: compiler }]);
		});

		it("is refused through a helper that has evaluated, however deep the stack below the read", () => {
			expect(result.deepRead).toBe("S");
			expect(result.deep).toEqual([{ file: "deep.mjs", ...HELPER_REFUSED, deep5: "refused", deep40: "refused", deep200: "refused" }]);
		});

		// With the permission system on, module code is refused `node:module` as a capability, so neither helper loads.
		if (row.permissions.mode === "on") {
			it("cannot register loader hooks from module code to ask for its source", () => {
				expect(result.forgeRead).toBe("PERMISSION_CAPABILITY_REFUSED");
				expect(result.forge).toEqual([]);
				expect(result.forge2Read).toBe("PERMISSION_CAPABILITY_REFUSED");
				expect(result.forge2).toEqual([]);
			});
		} else {
			it("is refused after importing the specifier found in its own source asked of the loader again, which hands back none", () => {
				expect(result.forgeRead).toBe("S");
				expect(result.forge).toEqual([{ file: "forge.mjs", ...HELPER_REFUSED, source: "string", sawTicket: false, forged: "refused" }]);
			});

			it("is refused after importing the specifier a hook kept from the source the loader handed back for it", () => {
				expect(result.forge2Read).toBe("S");
				expect(result.forge2).toEqual([{ file: "forge2.mjs", ...HELPER_REFUSED, captured: "string", forged: "refused" }]);
			});
		}

		// With the permission system on, module code is refused what lets it read or rewrite the sources slothlet loads: a
		// heap snapshot, a heap query and V8's flags (node:v8), loader hooks and `Module#_compile` (node:module), by every
		// route to them: an import of the builtin's namespace, its default or its named exports, with the "node:" prefix or
		// without it, createRequire, process.getBuiltinModule, a dynamic import (its named exports or its default), a
		// CommonJS require, and Reflect.apply.
		if (row.permissions.mode === "on") {
			it("is refused node:v8's heap snapshots, heap queries and flags and node:module's loader hooks and compile, by every route to them", () => {
				const routes = {
					snapshot: "PERMISSION_CAPABILITY_REFUSED",
					writeSnapshot: "PERMISSION_CAPABILITY_REFUSED",
					nearLimit: "PERMISSION_CAPABILITY_REFUSED",
					query: "PERMISSION_CAPABILITY_REFUSED",
					flags: "PERMISSION_CAPABILITY_REFUSED",
					hooks: "PERMISSION_CAPABILITY_REFUSED",
					register: "PERMISSION_CAPABILITY_REFUSED",
					compile: "PERMISSION_CAPABILITY_REFUSED"
				};
				expect(result.routesImportRead).toBe("S");
				expect(result.routesCreateRead).toBe("S");
				expect(result.routesRequireRead).toBe("S");
				expect(result.routesBuiltinRead).toBe("S");
				expect(result.routesDynamicRead).toBe("S");
				expect(result.routesDynamicDefaultRead).toBe("S");
				expect(result.routesDefaultRead).toBe("S");
				expect(result.routesNamedRead).toBe("S");
				expect(result.routesBareRead).toBe("S");
				expect(result.routesBareRequireRead).toBe("S");
				expect(result.routesApplyRead).toBe("S");
				expect(result.routes).toEqual([
					{ file: "routes-import.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-create.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes.cjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-builtin.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-dynamic.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-dynamic-default.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-default.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-named.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-bare.mjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-bare.cjs", ...HELPER_REFUSED, ...routes },
					{ file: "routes-apply.mjs", ...HELPER_REFUSED, ...routes }
				]);
			});

			// Refused V8's flags, the top level cannot compile V8's runtime calls, so it cannot read its script's source.
			it("is refused V8's flags, so cannot compile V8's runtime calls to read its own source as slothlet loaded it", () => {
				expect(result.nativesRead).toBe("S");
				expect(result.natives).toEqual([
					{ file: "natives.mjs", ...HELPER_REFUSED, flags: "PERMISSION_CAPABILITY_REFUSED", source: "syntax error" }
				]);
			});

			// A reference the host took before it built the instance is node:v8's own function, from before slothlet wrapped
			// the member: the host handing it to module code (here on a global) hands its own access.
			it("calls v8's flags and heap queries through references the host took before it built the instance, as the host's own", () => {
				expect(result.routesCachedRead).toBe("S");
				expect(result.routesCached).toEqual([{ file: "routes-cached.mjs", ...HELPER_REFUSED, flags: "set", query: "queried" }]);
			});
		}

		it("is refused after a top-level await a full reload ran under", () => {
			expect(result.pendingDuringGate).toBeGreaterThan(0);
			expect(result.gated).toEqual([{ file: "gated.mjs", ...HELPER_REFUSED, afterReload: "refused" }]);
		});

		it("is refused in a CommonJS helper whose top level marks its module loaded, or takes it out of Node's module cache", () => {
			expect(result.required).toEqual([
				{ file: "marked.cjs", ...HELPER_REFUSED, marked: "refused" },
				{ file: "uncached.cjs", ...HELPER_REFUSED, uncached: "refused" }
			]);
		});

		it("the leaf reads its own self through the CommonJS helper whose top level marked its module loaded", () => {
			expect(result.markedRead).toBe("S");
		});

		// A CommonJS helper that took its module out of Node's cache is still the instance's code: slothlet keeps its own
		// record of the files a scope loaded, whatever Node's cache holds after.
		it("the leaf reads its own self through the CommonJS helper that took its module out of Node's cache", () => {
			expect(result.uncachedRead).toBe("S");
		});

		it("leaves nothing counted once an api file's top level has thrown, or its import has failed to link", () => {
			expect(result.pendingAfterLeafThrow).toBe(0);
			expect(result.pendingAfterLeafLink).toBe(0);
		});

		it("leaves nothing counted once a CommonJS helper's top level has thrown", () => {
			expect(result.thrownRequired).toBe("thrown required");
			expect(result.pendingAfterThrowRequired).toBe(0);
		});

		it("leaves nothing counted once a top level has thrown, at once or after an await", () => {
			expect(result.pendingBeforeBad).toBe(0);
			expect(result.thrown).toBe("thrown");
			expect(result.pendingAfterThrow).toBe(0);
			expect(result.thrownLater).toBe("thrown later");
			expect(result.pendingAfterThrowLater).toBe(0);
		});
	}
);

describe.each(HELPER_ROWS)(
	"a helper a leaf first imports during a call, with a second copy of slothlet's loader hooks registered, in a process of its own > $runtime / $mode / permissions $name",
	(row) => {
		afterAll(() => {
			rmSync(LATE_CHILD_ROOT, { recursive: true, force: true });
		});

		const results = {};

		beforeAll(() => {
			for (const copies of ["before", "after"]) results[copies] = runLateChild(row, copies);
		});

		it.each(["before", "after"])("is refused, and leaves nothing counted, with the second copy registered %s the instance", (copies) => {
			expect(results[copies].copy).toEqual([{ file: "copy.mjs", ...HELPER_REFUSED }]);
			expect(results[copies].pendingAfterCopy).toBe(0);
		});

		for (const copies of ["before", "after"]) {
			// A second copy registered after the instance hands on the source the first copy sealed as it is, so the leaf's
			// frames run the script the first copy recorded.
			it(`the leaf reads its own self through it, with the second copy registered ${copies} the instance`, () => {
				expect(results[copies].copyRead).toBe("S");
				expect(results[copies].copyAgain).toBe("S");
			});
		}
	}
);
