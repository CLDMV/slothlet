/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/top-level-self-reload-in-run.test.vitest.mjs
 *	@Date: 2026-12-19T17:55:04-08:00 (1797731704)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:20-08:00 (1798825460)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file's top level reads no `self` when it loads inside a flow the host opened (#1696): a lazy file's
 * first load made inside `api.slothlet.context.run()` or `scope()` refuses the top level the way a load outside a run
 * does, and a reload started inside a `run()` is refused outright (`RUN_LIFECYCLE_REFUSED`, #2170).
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
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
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

		it("is refused on a first load made inside run(), and the closure reads self after it", async () => {
			await build(false);
			await api.slothlet.context.run({ user: "u" }, async () => {
				expect(await api.mnt.q.w.f()).toBe(true);
			});
			expectRefusedThenHeld(1);
		});

		for (const isolation of ["full", "partial"]) {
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

		it("a reload started inside run() is refused", async () => {
			await build();
			await expect(api.slothlet.context.run({ user: "u" }, async () => api.slothlet.reload())).rejects.toMatchObject({
				code: "RUN_LIFECYCLE_REFUSED"
			});
		});
	}
);
