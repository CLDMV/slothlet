/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/top-level-self-refused.test.vitest.mjs
 *	@Date: 2026-12-19T09:02:27-08:00 (1797699747)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T09:23:01-08:00 (1797700981)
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
