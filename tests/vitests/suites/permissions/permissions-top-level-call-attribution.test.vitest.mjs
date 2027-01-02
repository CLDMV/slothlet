/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-call-attribution.test.vitest.mjs
 *	@Date: 2026-12-19T10:22:09-08:00 (1797704529)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:30:17-08:00 (1797712217)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call a file's top level makes as the file loads, through an api the host handed it, is decided as the
 * file's module path (docs/PERMISSIONS.md, "File-level code has its own permission path"; #1716): allowed with no rule
 * or an allow rule on that path, refused under a deny rule on it, and not reached by a rule on the file's leaves alone.
 * The same holds on both runtimes, eager and lazy, for a call into a leaf of another module and of the file's own
 * module, and for a call made after a top-level `await`. A package's code, a host file's or a lib file's between the
 * file's code and the call acts for the file's code, after an `await` in it too (past 1024 frames of it the call is
 * refused); a leaf it calls runs as itself, a leaf the host added included, and so does a lib file's function a leaf
 * runs. Code the top level hands a leaf runs under that leaf's call as well, and a leaf's own function or an api node
 * it hands over is checked for its path. Another instance's copy of the file is never decided as this instance's load.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S"). A module mounted at `mnt` holds
 * `peer.mjs` (`get()` returns "P") and `q/w.mjs`, whose module path is `mnt.q.w`. The file's top level calls a leaf
 * through the host's api (kept on a global) and pushes the answer, or the error's code and the caller it names, to a log.
 * A call into the root module's `secret.get` is made as the module is added; a call into the file's own module's
 * `peer.get` is made as the file loads again (eager: a reload of `mnt.q.w`; lazy: its first load, `peer` already
 * loaded). Every step is awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-call-attribution
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-call-attribution");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletTopLevelCallLog";
const HOST = "__slothletTopLevelCallHost";
const RELAY = "__slothletTopLevelCallRelay";
const HELD = "__slothletTopLevelCallHeld";

/**
 * Builds the source of `q/w.mjs`: its top level runs `lines` to set `answer`, then logs it.
 * @param {string[]} lines - The top-level lines that set `answer`.
 * @returns {string} The file's source.
 */
function topLevel(lines) {
	return [
		`let answer;`,
		`try {`,
		...lines.map((line) => `\t${line}`),
		`} catch (error) {`,
		`\tconst named = /caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null;`,
		`\tanswer = \`\${error?.code ?? String(error)}:\${named}\`;`,
		`}`,
		`globalThis.${LOG}.push(answer);`,
		`export function f() {`,
		`\treturn true;`,
		`}`,
		``
	].join("\n");
}

const DENIED = "PERMISSION_DENIED:mnt.q.w";

/**
 * The rule sets, each with the answer the top level's call gets under it.
 * @param {string} target - The rules' target.
 * @param {string} value - What the leaf returns.
 * @returns {Array<{name: string, rules: object[], expected: string}>} The rule sets.
 */
function ruleSets(target, value) {
	return [
		{ name: "no rule", rules: [], expected: value },
		{ name: "an allow rule on the module path", rules: [{ caller: "mnt.q.w", target, effect: "allow" }], expected: value },
		{ name: "a deny rule on the module path", rules: [{ caller: "mnt.q.w", target, effect: "deny" }], expected: DENIED },
		{ name: "a deny rule on mnt.**", rules: [{ caller: "mnt.**", target, effect: "deny" }], expected: DENIED },
		{ name: "a deny rule on its leaves alone", rules: [{ caller: "mnt.q.w.*", target, effect: "deny" }], expected: value }
	];
}

/**
 * The lib-file cases, run in a Node process of their own: for each rule set, a leaf `bx.x` and the file both import
 * `lib/shared.mjs`, whose `h()` calls `secret.get` through the host's api; the file's top level calls `bx.x()`, then
 * `h()`, and logs each answer (or the error's code and the caller it names).
 * @type {string}
 */
const LIB_CHILD = [
	`import path from "node:path";`,
	`import { mkdirSync, rmSync, writeFileSync } from "node:fs";`,
	`import slothlet from "@cldmv/slothlet";`,
	`const [root, runtime, mode, sets] = JSON.parse(process.argv[process.argv.length - 1]);`,
	`const named = "const named = (error) => \`\${error?.code ?? String(error)}:\${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}\`;";`,
	`const result = [];`,
	`for (const rules of sets) {`,
	`\trmSync(root, { recursive: true, force: true });`,
	`\tfor (const folder of ["api", "lib", "mnt/q"]) mkdirSync(path.join(root, folder), { recursive: true });`,
	`\twriteFileSync(path.join(root, "api", "secret.mjs"), 'export function get() {\\n\\treturn "S";\\n}\\n');`,
	`\twriteFileSync(path.join(root, "lib", "shared.mjs"), "export function h() {\\n\\treturn globalThis.__libHost.secret.get();\\n}\\n");`,
	`\twriteFileSync(path.join(root, "api", "bx.mjs"), 'import { h } from "../lib/shared.mjs";\\nexport function x() {\\n\\treturn h();\\n}\\n');`,
	`\twriteFileSync(`,
	`\t\tpath.join(root, "mnt", "q", "w.mjs"),`,
	`\t\t[`,
	`\t\t\t'import { h } from "../../lib/shared.mjs";',`,
	`\t\t\tnamed,`,
	`\t\t\t"try {\\n\\tglobalThis.__libLog.push(await globalThis.__libHost.bx.x());\\n} catch (error) {\\n\\tglobalThis.__libLog.push(named(error));\\n}",`,
	`\t\t\t"try {\\n\\tglobalThis.__libLog.push(await h());\\n} catch (error) {\\n\\tglobalThis.__libLog.push(named(error));\\n}",`,
	`\t\t\t"export function f() {\\n\\treturn true;\\n}",`,
	`\t\t\t""`,
	`\t\t].join("\\n")`,
	`\t);`,
	`\tglobalThis.__libLog = [];`,
	`\tconst api = await slothlet({ base: path.join(root, "api"), runtime, mode, silent: true, permissions: { mode: "on", rules } });`,
	`\tglobalThis.__libHost = api;`,
	`\ttry {`,
	`\t\tawait api.slothlet.api.add("mnt", path.join(root, "mnt"), { id: "mnt-mod" });`,
	`\t\tawait api.mnt.q.w.f();`,
	`\t} finally {`,
	`\t\tawait api.slothlet.shutdown();`,
	`\t}`,
	`\tresult.push(globalThis.__libLog);`,
	`}`,
	`rmSync(root, { recursive: true, force: true });`,
	`process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");`,
	``
].join("\n");

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) rows.push({ runtime, mode });
}

describe.each(rows)("a call a file's top level makes as it loads > $runtime / $mode", ({ runtime, mode }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		writeFileSync(path.join(MOUNT, "peer.mjs"), `export function get() {\n\treturn "P";\n}\n`);
		globalThis[LOG] = [];
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HOST];
		delete globalThis[LOG];
		delete globalThis[RELAY];
		delete globalThis[HELD];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Writes `q/w.mjs`, builds the instance with the rules and mounts the module at `mnt`.
	 * @param {string} source - The file's source.
	 * @param {object[]} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	async function build(source, rules) {
		writeFileSync(FILE, source);
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
		globalThis[HOST] = api;
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
	}

	describe.each(ruleSets("secret.**", "S"))("into a leaf of another module, $name", ({ rules, expected }) => {
		it("is decided as the file's module path", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.secret.get();`]), rules);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected]);
		});

		it("is decided as the file's module path after a top-level await", async () => {
			await build(topLevel([`await null;`, `answer = await globalThis.${HOST}.secret.get();`]), rules);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected]);
		});
	});

	describe.each(ruleSets("mnt.peer.**", "P"))("into a leaf of its own module, $name", ({ rules, expected }) => {
		it("is decided as the file's module path", async () => {
			await build(topLevel([`answer = globalThis.${HOST}.mnt ? await globalThis.${HOST}.mnt.peer.get() : "none";`]), rules);
			if (mode === "eager") {
				// The eager build loads the file before `api.mnt` exists; the reload loads it again with `peer` in place.
				expect(globalThis[LOG]).toEqual(["none"]);
				await api.slothlet.api.reload("mnt.q.w");
				expect(globalThis[LOG].slice(1)).toEqual([expected]);
			} else {
				expect(await api.mnt.peer.get()).toBe("P");
				expect(await api.mnt.q.w.f()).toBe(true);
				expect(globalThis[LOG]).toEqual([expected]);
			}
		});
	});

	it("a leaf the top level calls runs as itself, not as the file", async () => {
		writeFileSync(
			path.join(BASE, "relay.mjs"),
			[`import { self } from "@cldmv/slothlet/runtime";`, `export async function get() {`, `\treturn self.secret.get();`, `}`, ``].join(
				"\n"
			)
		);
		await build(topLevel([`answer = await globalThis.${HOST}.relay.get();`]), [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }]);
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis[LOG]).toEqual(["S"]);
	});

	describe("through a package's or a host file's code", () => {
		/**
		 * Writes the host file, the lib file and the packages the file's top level calls through: each ends in a call to
		 * `secret.get` through the host's api. The host file is loaded by the host and kept on a global.
		 * @returns {Promise<void>}
		 */
		async function writeRelays() {
			const call = `globalThis.${HOST}.secret.get()`;
			const relay = [
				`export function relay() {`,
				`\treturn ${call};`,
				`}`,
				`export async function later() {`,
				`\tawait null;`,
				`\treturn ${call};`,
				`}`,
				`export function deep(depth) {`,
				`\treturn depth > 0 ? deep(depth - 1) : ${call};`,
				`}`,
				``
			].join("\n");
			for (const folder of ["host", "lib"]) {
				mkdirSync(path.join(ROOT, folder), { recursive: true });
				writeFileSync(path.join(ROOT, folder, "relay.mjs"), relay);
			}
			for (const name of ["rvpkg", "rvpkg2"]) {
				mkdirSync(path.join(ROOT, "node_modules", name), { recursive: true });
				writeFileSync(
					path.join(ROOT, "node_modules", name, "package.json"),
					JSON.stringify({ name, version: "1.0.0", type: "module", exports: "./index.mjs" })
				);
			}
			writeFileSync(
				path.join(ROOT, "node_modules", "rvpkg", "index.mjs"),
				`export function relay() {\n\treturn ${call};\n}\nexport async function later() {\n\tawait null;\n\treturn ${call};\n}\n`
			);
			writeFileSync(
				path.join(ROOT, "node_modules", "rvpkg2", "index.mjs"),
				[
					`import { relay as inner, later as innerLater } from "rvpkg";`,
					`export function relay() {`,
					`\treturn inner();`,
					`}`,
					`export async function later() {`,
					`\tawait null;`,
					`\treturn await innerLater();`,
					`}`,
					``
				].join("\n")
			);
			globalThis[RELAY] = await import(pathToFileURL(path.join(ROOT, "host", "relay.mjs")).href);
		}

		const routes = [
			{ name: "a host file", head: [], call: `globalThis.${RELAY}.relay()`, later: `globalThis.${RELAY}.later()` },
			{ name: "a lib file it imports", head: [`import { relay, later } from "../../lib/relay.mjs";`], call: `relay()`, later: `later()` },
			{ name: "a package", head: [`import { relay, later } from "rvpkg";`], call: `relay()`, later: `later()` },
			{ name: "two packages", head: [`import { relay, later } from "rvpkg2";`], call: `relay()`, later: `later()` }
		];
		const sets = [
			{ name: "no rule", rules: [], expected: "S" },
			{ name: "a deny rule on mnt.**", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }], expected: DENIED }
		];
		describe.each(routes)("$name", ({ head, call, later }) => {
			it.each(sets)("is decided as the file's module path, $name", async ({ rules, expected }) => {
				await writeRelays();
				await build([...head, topLevel([`answer = await ${call};`])].join("\n"), rules);
				expect(await api.mnt.q.w.f()).toBe(true);
				expect(globalThis[LOG]).toEqual([expected]);
			});

			// The code resumed past an `await` in the package's (or host file's) function is still the file's call: the
			// file's top level is the code waiting on it.
			it.each(sets)("is decided as the file's module path when that code awaits first, $name", async ({ rules, expected }) => {
				await writeRelays();
				await build([...head, topLevel([`answer = await ${later};`])].join("\n"), rules);
				expect(await api.mnt.q.w.f()).toBe(true);
				expect(globalThis[LOG]).toEqual([expected]);
			});
		});

		it.each(sets)("a leaf the host added as an object runs as itself, $name", async ({ rules }) => {
			await writeRelays();
			writeFileSync(FILE, topLevel([`answer = await globalThis.${HOST}.hrec.apply();`]));
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
			globalThis[HOST] = api;
			await api.slothlet.api.add("hrec", { apply: () => globalThis[HOST].secret.get() });
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual(["S"]);
		});

		// The package's file is a CommonJS one, loaded by Node's own `require` as the host's code loads an installed package.
		it.each(sets)("a leaf the host added whose function is a package's runs as itself, $name", async ({ rules }) => {
			await writeRelays();
			mkdirSync(path.join(ROOT, "node_modules", "rvcjs"), { recursive: true });
			writeFileSync(
				path.join(ROOT, "node_modules", "rvcjs", "index.js"),
				`exports.relay = function relay() {\n\treturn globalThis.${HOST}.secret.get();\n};\n`
			);
			const { relay } = createRequire(import.meta.url)(path.join(ROOT, "node_modules", "rvcjs", "index.js"));
			writeFileSync(FILE, topLevel([`answer = await globalThis.${HOST}.pkrec.relay();`]));
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
			globalThis[HOST] = api;
			await api.slothlet.api.add("pkrec", { relay });
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual(["S"]);
		});

		it("is refused past 1024 frames of such code, whatever the rules", async () => {
			await writeRelays();
			await build(topLevel([`answer = await globalThis.${RELAY}.deep(1100);`]), []);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual(["PERMISSION_DENIED:null"]);
		});

		// While the file's load waits on an `await`, the host's own call is the host's, however deep its code goes: only a
		// call made in the load's own flow is refused past 1024 frames.
		it("a call the host makes while the load waits is the host's, past 1024 frames too", async () => {
			await writeRelays();
			writeFileSync(
				FILE,
				[`globalThis.${HELD}.parked();`, `await globalThis.${HELD}.gate;`, `export function f() {`, `\treturn true;`, `}`, ``].join("\n")
			);
			let open;
			let parked;
			const waiting = new Promise((resolve) => (parked = resolve));
			globalThis[HELD] = { parked, gate: new Promise((resolve) => (open = resolve)) };
			api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules: [] } });
			globalThis[HOST] = api;
			let load;
			if (mode === "eager") load = api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			else {
				await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
				load = api.mnt.q.w.f();
			}
			let answer;
			try {
				await waiting;
				try {
					answer = globalThis[RELAY].deep(1100);
				} catch (error) {
					answer = error?.code ?? String(error);
				}
			} finally {
				open();
				await load;
			}
			expect(answer).toBe("S");
		});
	});

	describe("code the top level hands to a leaf", () => {
		beforeEach(() => {
			writeFileSync(path.join(BASE, "relay2.mjs"), `export function run(fn) {\n\treturn fn();\n}\n`);
		});

		const sets = [
			{ name: "no rule", rules: [], expected: "S" },
			{ name: "a deny rule on mnt.**", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }], expected: DENIED },
			{
				name: "a deny rule on the leaf it runs inside",
				rules: [{ caller: "relay2.**", target: "secret.**", effect: "deny" }],
				expected: "PERMISSION_DENIED:relay2.run"
			}
		];
		it.each(sets)("runs as the file's module path under the leaf it runs inside, $name", async ({ rules, expected }) => {
			await build(topLevel([`answer = await globalThis.${HOST}.relay2.run(() => globalThis.${HOST}.secret.get());`]), rules);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected]);
		});

		it("a leaf's own function handed over is checked for the file's module path", async () => {
			writeFileSync(
				path.join(BASE, "holder.mjs"),
				[
					`export function get() {`,
					`\treturn "H";`,
					`}`,
					`export function share() {`,
					`\tglobalThis.${HELD} = get;`,
					`\treturn true;`,
					`}`,
					``
				].join("\n")
			);
			await build(
				topLevel([`await globalThis.${HOST}.holder.share();`, `answer = await globalThis.${HOST}.relay2.run(globalThis.${HELD});`]),
				[{ caller: "mnt.q.w", target: "holder.get", effect: "deny" }]
			);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([DENIED]);
		});

		// A leaf that reads `self.holder.get` and hands it to `relay2.run` is held to `holder.get` for it; the file is held
		// to it the same way for the node it reads through the host's api and hands over.
		it.each([
			{ name: "no rule", rules: [], expected: "H" },
			{ name: "a deny rule on mnt.**", rules: [{ caller: "mnt.**", target: "holder.**", effect: "deny" }], expected: DENIED }
		])("an api node handed over is checked for the file's module path, $name", async ({ rules, expected }) => {
			writeFileSync(path.join(BASE, "holder.mjs"), `export function get() {\n\treturn "H";\n}\n`);
			await build(topLevel([`answer = await globalThis.${HOST}.relay2.run(globalThis.${HOST}.holder.get);`]), rules);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected]);
		});
	});

	// Vitest's module runner loads files past the hooks that keep slothlet's record of which api files import a lib file,
	// so these cases run in a Node process of their own, where the record is kept as in any host.
	describe("through a lib file a leaf imports as well", () => {
		// First the file's call into the leaf, which runs the lib file's function as the leaf; then the file's own call
		// into the lib file's function, which is the file's.
		it("its function runs as whoever called it", () => {
			const sets = [
				{ rules: [], expected: ["S", "S"] },
				{ rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }], expected: ["S", DENIED] },
				{ rules: [{ caller: "bx.**", target: "secret.**", effect: "deny" }], expected: ["PERMISSION_DENIED:bx.x", "S"] }
			];
			const root = path.join(ROOT, `lib-${runtime}-${mode}`);
			const child = spawnSync(
				process.execPath,
				[
					"--conditions=slothlet-dev",
					"--input-type=module",
					"-e",
					LIB_CHILD,
					JSON.stringify([root, runtime, mode, sets.map((set) => set.rules)])
				],
				{ cwd: process.cwd(), encoding: "utf8", timeout: 120000 }
			);
			const line = String(child.stdout)
				.split("\n")
				.find((text) => text.startsWith("RESULT "));
			if (!line) throw new Error(`no result: ${child.stderr}`);
			expect(JSON.parse(line.slice("RESULT ".length))).toEqual(sets.map((set) => set.expected));
		});
	});

	// Another instance loads its own copy of the file, with the same module id, while this instance's load of it waits:
	// that copy's call into this instance's api is not this instance's load, and this instance's rule on the file's
	// module path does not decide it.
	it("another instance's copy of the file is not decided as this instance's load", async () => {
		writeFileSync(
			FILE,
			[
				`if (!globalThis.${HELD}) {`,
				`\tglobalThis.${HELD} = true;`,
				`\tglobalThis.${RELAY}.parked();`,
				`\tawait globalThis.${RELAY}.gate;`,
				`} else {`,
				`\ttry {`,
				`\t\tglobalThis.${LOG}.push(await globalThis.${HOST}.secret.get());`,
				`\t} catch (error) {`,
				`\t\tglobalThis.${LOG}.push(\`\${error.code}:\${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}\`);`,
				`\t}`,
				`}`,
				`export function f() {`,
				`\treturn true;`,
				`}`,
				``
			].join("\n")
		);
		let open;
		let parked;
		const waiting = new Promise((resolve) => (parked = resolve));
		globalThis[RELAY] = { parked, gate: new Promise((resolve) => (open = resolve)) };
		api = await slothlet({
			base: BASE,
			runtime,
			mode,
			silent: true,
			permissions: { mode: "on", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }] }
		});
		globalThis[HOST] = api;
		const other = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules: [] } });
		try {
			let first;
			if (mode === "eager") first = api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			else {
				await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
				first = api.mnt.q.w.f();
			}
			await waiting;
			await other.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await other.mnt.q.w.f()).toBe(true);
			open();
			await first;
		} finally {
			open();
			await other.slothlet.shutdown();
		}
		expect(globalThis[LOG]).toEqual(["S"]);
	});
});
