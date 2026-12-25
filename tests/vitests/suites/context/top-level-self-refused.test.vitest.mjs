/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/top-level-self-refused.test.vitest.mjs
 *	@Date: 2026-12-19T09:02:27-08:00 (1797699747)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T15:11:37-08:00 (1798240297)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file's top level never reads `self`: it runs before the file's leaves exist, on the first load and on
 * every reload (by path, by folder, of the whole instance), on both runtimes, eager and lazy, with the permission system
 * on, off or disabled, with or without a rule for the file. Code the file exports keeps reading `self` once it has loaded,
 * and a lifecycle routine still reads it for its setup.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S") and `setup.mjs`, whose `initialize`
 * routine keeps what `self.secret.get()` answered. A module mounted at `mnt` holds `q/w.mjs`, whose top level reads
 * `self.secret.get()` and pushes the answer (or the error's code) to a log, and whose `f()` reads it when called. Each
 * row loads the file, reloads it one way, and checks every evaluation the log saw. Every step is awaited; no timers.
 *
 * The second block writes its own `q/w.mjs` per row, beside `viaself.mjs` in the base (`read()` and `later()` return
 * `self.secret.get()`, `later()` after an `await`; `reloadW()` reloads `mnt.q.w` through the host's api) and files
 * outside the api (`lib/`) that import nothing of slothlet's. The refusal is the top level's alone: a leaf it calls
 * through an api the host handed it reads its own `self` (the leaf's file loaded or not, the leaf awaiting first or not,
 * on the first load and on a reload), and a timer it set reads `self` once it fires after the load. A function outside
 * the api the top level hands `self` to (directly, or far down a recursion), a read after a plain top-level `await`,
 * `Object.keys(self)`, a reload started inside a leaf call and a CommonJS file are refused, and so are a microtask the
 * top level queues (with a leaf call made first or not) and a callback it hands a leaf (`viaself.run(fn)` calls `fn`),
 * which runs as the top level, on the first load and on a reload. The last blocks put a deny on the leaf's own path (the
 * leaf's read is refused as the leaf).
 * The timer and the held load wait on gates the row opens, never on time.
 *
 * A CommonJS leaf's old copy keeps its own `self` when its new copy, loading, calls a function of it: the new copy's top
 * level reads no `self`, and the old copy's code is a leaf's, not a top level.
 * @module tests/vitests/suites/context/top-level-self-refused
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "top-level-self-refused");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletTopLevelSelfLog";
const GATE = "__slothletTopLevelSelfGate";

const W = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`const gate = globalThis.${GATE};`,
	`if (gate) {`,
	`\tgate.entered();`,
	`\tawait gate.open;`,
	`}`,
	`let answer;`,
	`try {`,
	`\tanswer = await self.secret.get();`,
	`} catch (error) {`,
	`\tanswer = error?.code ?? String(error);`,
	`}`,
	`globalThis.${LOG}.push(answer);`,
	`export async function f() {`,
	`\ttry {`,
	`\t\treturn await self.secret.get();`,
	`\t} catch (error) {`,
	`\t\treturn error?.code ?? String(error);`,
	`\t}`,
	`}`,
	``
].join("\n");

const SETUP = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`let answer = null;`,
	`export async function initialize() {`,
	`\ttry {`,
	`\t\tanswer = await self.secret.get();`,
	`\t} catch (error) {`,
	`\t\tanswer = error?.code ?? String(error);`,
	`\t}`,
	`}`,
	`export function read() {`,
	`\treturn answer;`,
	`}`,
	``
].join("\n");

const PERMISSIONS = [
	{ name: "on, no rule", permissions: { mode: "on", rules: [] }, call: "S" },
	{
		name: "on, an allow rule",
		permissions: { mode: "on", rules: [{ caller: "mnt.**", target: "secret.**", effect: "allow" }] },
		call: "S"
	},
	{
		name: "on, a deny rule",
		permissions: { mode: "on", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }] },
		call: "PERMISSION_DENIED"
	},
	{ name: "off", permissions: { mode: "off" }, call: "S" },
	{ name: "disabled", permissions: { mode: "disabled" }, call: "S" }
];

const RELOADS = [
	{ name: "a reload of the file's path", run: (api) => api.slothlet.api.reload("mnt.q.w") },
	{ name: "a reload of its folder", run: (api) => api.slothlet.api.reload("mnt.q") },
	{ name: "a reload of its module", run: (api) => api.slothlet.api.reload("mnt") },
	{ name: "a full reload", run: (api) => api.slothlet.reload() }
];

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const entry of PERMISSIONS) rows.push({ runtime, mode, ...entry });
	}
}

/**
 * Installs a gate the file waits at before its top level reads `self`.
 * @returns {{ entered: Promise<void>, release: () => void }} The promise that settles once the load is held, and the opener.
 */
function installGate() {
	let entered;
	let release;
	const enteredP = new Promise((resolve) => (entered = resolve));
	const open = new Promise((resolve) => (release = resolve));
	globalThis[GATE] = { entered, open, release };
	return { entered: enteredP, release };
}

describe.each(rows)(
	"a file's top level never reads self > $runtime / $mode / permissions $name",
	({ runtime, mode, permissions, call }) => {
		let api;

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(BASE, "setup.mjs"), SETUP);
			writeFileSync(FILE, W);
			globalThis[LOG] = [];
		});

		afterEach(async () => {
			// A row that failed with the load still held lets it go, so the instance shuts down.
			globalThis[GATE]?.release?.();
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[GATE];
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		/**
		 * Builds the instance and mounts the module.
		 * @returns {Promise<void>}
		 */
		async function build() {
			const routines = { entries: [{ name: "initialize", mode: "startup", recursive: true }] };
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions, routines });
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
		}

		it("is refused on the first load, and the exported function reads self once loaded", async () => {
			await build();
			expect(await api.mnt.q.w.f()).toBe(call);
			expect(globalThis[LOG]).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
		});

		it.each(RELOADS)("is refused again on $name", async ({ run }) => {
			await build();
			expect(await api.mnt.q.w.f()).toBe(call);
			await run(api);
			expect(await api.mnt.q.w.f()).toBe(call);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
		});

		// A lazy file only: an eager file has finished loading before add() resolves.
		if (mode === "lazy")
			it("is refused on a reload of its folder made while the first load is in flight", async () => {
				await build();
				const gate = installGate();
				const held = (async () => void (await api.mnt.q.w))();
				await gate.entered;
				delete globalThis[GATE];
				await api.slothlet.api.reload("mnt.q");
				gate.release();
				await held;
				expect(await api.mnt.q.w.f()).toBe(call);
				expect(globalThis[LOG].length).toBeGreaterThan(0);
				expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
			});

		it("leaves self to a lifecycle routine for setup, at startup and when called after a reload", async () => {
			await build();
			expect(await api.setup.read()).toBe("S");
			await api.slothlet.reload();
			await api.setup.initialize();
			expect(await api.setup.read()).toBe("S");
		});
	}
);

const HOST = "__slothletTopLevelSelfHost";
const TIMER = "__slothletTopLevelSelfTimer";
const LIB = path.join(ROOT, "lib", "helper.mjs");

const VIASELF = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`export async function read() {`,
	`\treturn self.secret.get();`,
	`}`,
	`export async function later() {`,
	`\tawait null;`,
	`\treturn self.secret.get();`,
	`}`,
	`export function run(fn) {`,
	`\treturn fn();`,
	`}`,
	`export async function reloadW() {`,
	`\tawait globalThis.${HOST}.slothlet.api.reload("mnt.q.w");`,
	`}`,
	``
].join("\n");

// A file outside the api: it imports nothing of slothlet's, and reads through the `self` it is handed.
const HELPER = [`export async function read(api) {`, `\treturn api.secret.get();`, `}`, ``].join("\n");

/**
 * Builds the source of a `q/w.mjs` whose top level computes `answer` with the given lines, then logs it.
 * @param {string[]} lines - The top-level lines that set `answer`.
 * @param {string[]} [head] - Import lines placed first.
 * @returns {string} The file's source.
 */
function topLevel(lines, head = []) {
	return [
		`import { self } from "@cldmv/slothlet/runtime";`,
		...head,
		`let answer;`,
		`try {`,
		...lines.map((line) => `\t${line}`),
		`} catch (error) {`,
		`\tanswer = error?.code ?? String(error);`,
		`}`,
		`globalThis.${LOG}.push(answer);`,
		`void self;`,
		`export function f() {`,
		`\treturn true;`,
		`}`,
		``
	].join("\n");
}

const CJS = [
	`const { self } = require("@cldmv/slothlet/runtime");`,
	`let answer;`,
	`try {`,
	`\tanswer = self.secret.get();`,
	`} catch (error) {`,
	`\tanswer = error?.code ?? String(error);`,
	`}`,
	`globalThis.${LOG}.push(answer);`,
	`module.exports = { f() { return true; } };`,
	``
].join("\n");

const TIMER_W = [
	`import { self } from "@cldmv/slothlet/runtime";`,
	`const timer = globalThis.${TIMER};`,
	`setTimeout(async () => {`,
	`\tawait timer.open;`,
	`\tlet answer;`,
	`\ttry {`,
	`\t\tanswer = await self.secret.get();`,
	`\t} catch (error) {`,
	`\t\tanswer = error?.code ?? String(error);`,
	`\t}`,
	`\ttimer.done(answer);`,
	`}, 0);`,
	`export function f() {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

describe.each(rows)(
	"what a file's top level calls and starts > $runtime / $mode / permissions $name",
	({ runtime, mode, permissions, call }) => {
		let api;

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			mkdirSync(path.dirname(LIB), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(BASE, "viaself.mjs"), VIASELF);
			writeFileSync(LIB, HELPER);
			globalThis[LOG] = [];
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[HOST];
			delete globalThis[TIMER];
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		/**
		 * Writes the mounted file, builds the instance, runs `before` with the host's api, mounts the module and loads the file.
		 * @param {string} source - The file's source.
		 * @param {{ file?: string, before?: (api: object) => Promise<void> }} [options] - The file name and a step run before the mount.
		 * @returns {Promise<void>}
		 */
		async function build(source, { file = "w.mjs", before } = {}) {
			writeFileSync(path.join(path.dirname(FILE), file), source);
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions });
			globalThis[HOST] = api;
			if (before) await before(api);
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
		}

		// #1716: on the async runtime with the permission system on, the top level's own call is refused before the leaf
		// runs: while the file first loads its module's node does not exist yet, and the load's store runs as no one
		// (PERMISSION_DENIED, caller null), where the file's module path is the caller the docs name. Once #1716 is fixed
		// these rows flip from `it.fails` to a plain `it`.
		const leafCall = runtime === "async" && permissions.mode === "on" ? it.fails : it;

		leafCall("a leaf of a file not loaded yet, called through the host's api, reads its own self", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.read();`]));
			expect(globalThis[LOG]).toEqual(["S"]);
		});

		leafCall("a leaf of a file already loaded, called through the host's api, reads its own self", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.read();`]), {
				before: async (host) => expect(await host.viaself.read()).toBe("S")
			});
			expect(globalThis[LOG]).toEqual(["S"]);
		});

		leafCall("a leaf that awaits before it reads self keeps its own self", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.later();`]));
			expect(globalThis[LOG]).toEqual(["S"]);
		});

		leafCall("a leaf that awaits before it reads self keeps its own self, its file already loaded", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.later();`]), {
				before: async (host) => expect(await host.viaself.later()).toBe("S")
			});
			expect(globalThis[LOG]).toEqual(["S"]);
		});

		it("a function outside the api the top level hands self to is refused, on the first load and on a reload", async () => {
			await build(topLevel([`answer = await read(self);`], [`import { read } from "../../lib/helper.mjs";`]));
			await api.slothlet.api.reload("mnt.q.w");
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
		});

		it("a read after a plain top-level await is refused", async () => {
			await build(topLevel([`await null;`, `answer = await self.secret.get();`]));
			expect(globalThis[LOG]).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
		});

		it("the top level sees no keys on self", async () => {
			await build(topLevel([`answer = Object.keys(self).length;`]));
			expect(globalThis[LOG]).toEqual([0]);
		});

		it("a timer the top level sets reads self once it fires after the load", async () => {
			let open;
			let done;
			const finished = new Promise((resolve) => (done = resolve));
			globalThis[TIMER] = { open: new Promise((resolve) => (open = resolve)), done };
			await build(TIMER_W);
			open();
			expect(await finished).toBe(call);
		});

		leafCall("a leaf of a file already loaded, called while the file reloads, reads its own self", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.read();`]));
			await api.slothlet.api.reload("mnt.q.w");
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["S"]));
		});

		it("is refused on a reload started from inside a leaf call", async () => {
			await build(topLevel([`answer = await self.secret.get();`]));
			await api.viaself.reloadW();
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
		});

		// A microtask the top level queues is the top level's own code: it reads no `self`, with or without a leaf call
		// made first (the leaf call's own refusal under #1716 is caught apart, so the microtask still runs).
		const MICROTASK = [
			`answer = await new Promise((resolve, reject) => queueMicrotask(() => {`,
			`\ttry {`,
			`\t\tresolve(self.secret.get());`,
			`\t} catch (error) {`,
			`\t\treject(error);`,
			`\t}`,
			`}));`
		];
		const LEAF_FIRST = [`try {`, `\tawait globalThis.${HOST}.viaself.run(() => 0);`, `} catch {}`];
		const MICROTASK_ROWS = [
			{ name: "with no leaf call before it", lines: MICROTASK },
			{ name: "after a leaf call", lines: [...LEAF_FIRST, ...MICROTASK] }
		];

		it.each(MICROTASK_ROWS)("a microtask the top level queues is refused on the first load, $name", async ({ lines }) => {
			await build(topLevel(lines));
			expect(globalThis[LOG]).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
		});

		it.each(MICROTASK_ROWS)("a microtask the top level queues is refused on a reload, $name", async ({ lines }) => {
			await build(topLevel(lines));
			await api.slothlet.api.reload("mnt.q.w");
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
		});

		// A closure the top level hands a leaf is the top level's code: it runs as the top level (#717), so it reads no
		// `self`, while the leaf's own code keeps its own (the rows above).
		leafCall("a closure the top level hands a leaf is refused on the first load", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.run(() => self.secret.get());`]));
			expect(globalThis[LOG]).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
		});

		leafCall("a closure the top level hands a leaf is refused on a reload", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.viaself.run(() => self.secret.get());`]));
			await api.slothlet.api.reload("mnt.q.w");
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
		});

		it("is refused in a CommonJS file that requires the runtime", async () => {
			await build(CJS, { file: "w.cjs" });
			expect(globalThis[LOG]).toEqual(["CONTEXT_NOT_ACTIVE_SELF"]);
		});
	}
);

const LEAF_DENY = { mode: "on", rules: [{ caller: "viaself.**", target: "secret.**", effect: "deny" }] };
const LEAF_DENY_ROWS = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) LEAF_DENY_ROWS.push({ runtime, mode });
}

describe.each(LEAF_DENY_ROWS)(
	"a deny on the leaf's own path, for a leaf a file's top level calls > $runtime / $mode",
	({ runtime, mode }) => {
		let api;

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(BASE, "viaself.mjs"), VIASELF);
			// The refusal's caller is logged with its code: the deny on the leaf's path decides it, never a refusal of the
			// top level's own call.
			writeFileSync(
				FILE,
				topLevel([
					`try {`,
					`\tanswer = await globalThis.${HOST}.viaself.read();`,
					`} catch (error) {`,
					`\tconst caller = error?.details?.caller;`,
					`\tanswer = [error?.code, caller == null ? null : [].concat(caller).join(".")];`,
					`}`
				])
			);
			globalThis[LOG] = [];
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[HOST];
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		// #1716: on the async runtime the top level's own call is refused before the leaf runs (caller null), so the
		// leaf's deny is never what decides it. Once #1716 is fixed this row flips from `it.fails` to a plain `it`.
		const row = runtime === "async" ? it.fails : it;

		row("the leaf's read is refused by the deny on its own path", async () => {
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: LEAF_DENY });
			globalThis[HOST] = api;
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([["PERMISSION_DENIED", "viaself.read"]]);
		});
	}
);

const OLD = "__slothletTopLevelSelfOld";

// The first copy keeps its reader on a global; every later copy calls it from its own top level.
const OLD_CJS = [
	`const { self } = require("@cldmv/slothlet/runtime");`,
	`function read() {`,
	`\ttry {`,
	`\t\treturn self.secret.get();`,
	`\t} catch (error) {`,
	`\t\treturn error?.code ?? String(error);`,
	`\t}`,
	`}`,
	`if (globalThis.${OLD}) globalThis.${LOG}.push(globalThis.${OLD}());`,
	`else globalThis.${OLD} = read;`,
	`module.exports = { f() { return true; } };`,
	``
].join("\n");

describe.each(rows)(
	"an old copy of a CommonJS leaf its new copy calls at its top level > $runtime / $mode / permissions $name",
	({ runtime, mode, permissions, call }) => {
		let api;

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(path.dirname(FILE), "w.cjs"), OLD_CJS);
			globalThis[LOG] = [];
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[OLD];
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		it.each(RELOADS)("reads its own self on $name", async ({ run }) => {
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions });
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([]);
			await run(api);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(0);
			expect(new Set(globalThis[LOG])).toEqual(new Set([call]));
		});
	}
);

// A file outside the api that reads through the `self` it is handed at the bottom of a deep recursion: its own frames
// are far more than a first look at the stack reaches before the loading file's.
const DEEP = [
	`export function readDeep(api, n) {`,
	`\tif (n <= 0) return api.secret.get();`,
	`\tconst value = readDeep(api, n - 1);`,
	`\treturn value;`,
	`}`,
	``
].join("\n");

describe.each([{ runtime: "async" }, { runtime: "live" }])(
	"self handed far down the stack by a file's top level > $runtime",
	({ runtime }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		it("is refused on the first load and on a reload", async () => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			mkdirSync(path.dirname(LIB), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(path.dirname(LIB), "deep.mjs"), DEEP);
			writeFileSync(FILE, topLevel([`answer = await readDeep(self, 60);`], [`import { readDeep } from "../../lib/deep.mjs";`]));
			globalThis[LOG] = [];
			api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			await api.slothlet.api.reload("mnt.q.w");
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG].length).toBeGreaterThan(1);
			expect(new Set(globalThis[LOG])).toEqual(new Set(["CONTEXT_NOT_ACTIVE_SELF"]));
		});
	}
);
