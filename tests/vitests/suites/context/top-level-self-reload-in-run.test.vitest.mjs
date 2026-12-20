/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/top-level-self-reload-in-run.test.vitest.mjs
 *	@Date: 2026-12-19T17:55:04-08:00 (1797731704)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:53:50-08:00 (1797738830)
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
