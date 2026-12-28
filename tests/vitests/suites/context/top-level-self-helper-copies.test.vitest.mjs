/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/top-level-self-helper-copies.test.vitest.mjs
 *	@Date: 2026-12-19T12:10:43-08:00 (1797711043)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:32:19-08:00 (1797712339)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A helper file's own top level never reads `self`, whichever copy of the helper is evaluating (#1696):
 * with `helpers: "module"` every importing api file loads a copy of its own, and a full reload loads every helper again,
 * so an api file already built from another copy, or before the reload, does not make the copy evaluating now a
 * finished one. A leaf calling a helper that has finished evaluating keeps its own `self` (#717).
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S") and `viahelper.mjs`, whose `read()`
 * returns `lib/top.mjs`'s `read()`. `lib/top.mjs` reads `self.secret.get()` at its own top level and logs the answer
 * (or the error's code); its `read()` returns `self.secret.get()`. A module mounted at `mnt` holds `q/w.mjs`, which
 * imports `lib/top.mjs` too and waits at a gate the row opens before it finishes loading.
 *
 * The first block runs in a Node process of its own, where slothlet's Node loader hooks record which files import the
 * helper (vitest's module runner loads files without them). Per row: the first load, an `api.slothlet.api.add()` of the
 * module (with the leaf called while `q/w.mjs` is held in its load), and a full reload. With `helpers: "module"` each of
 * those evaluates a copy of the helper, and each copy's top level is refused; with `helpers: "instance"` the mount
 * shares the instance's copy (no new evaluation) and the full reload evaluates a fresh one, refused too.
 *
 * The second block runs in the vitest process: the import record is seeded through the shared object's
 * `recordImports` (see `instance-imports-shared-readers`), so the same decisions run where coverage is read. The gate
 * waits on a promise the row settles, never on time.
 * @module tests/vitests/suites/context/top-level-self-helper-copies
 */

import path from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const REFUSED = "CONTEXT_NOT_ACTIVE_SELF";

const PERMISSIONS = [
	{ name: "on, no rule", permissions: { mode: "on", rules: [] } },
	{ name: "on, a deny rule on the mount", permissions: { mode: "on", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }] } },
	{ name: "off", permissions: { mode: "off" } },
	{ name: "disabled", permissions: { mode: "disabled" } }
];

const rows = [];
for (const helpers of ["module", "instance"]) {
	for (const runtime of ["async", "live"]) {
		for (const mode of ["eager", "lazy"]) {
			for (const entry of PERMISSIONS) rows.push({ helpers, runtime, mode, ...entry });
		}
	}
}

const CHILD_ROOT = path.join(process.cwd(), "tmp", "top-level-self-helper-copies-child");

const CHILD = [
	`import path from "node:path";`,
	`import { mkdirSync, rmSync, writeFileSync } from "node:fs";`,
	`import slothlet from "@cldmv/slothlet";`,
	`const [root, runtime, mode, helpers, permissions] = JSON.parse(process.argv[1]);`,
	`const BASE = path.join(root, "api");`,
	`const MOUNT = path.join(root, "mnt");`,
	`const SELF = 'import { self } from "@cldmv/slothlet/runtime";';`,
	`rmSync(root, { recursive: true, force: true });`,
	`mkdirSync(BASE, { recursive: true });`,
	`mkdirSync(path.join(MOUNT, "q"), { recursive: true });`,
	`mkdirSync(path.join(root, "lib"), { recursive: true });`,
	`writeFileSync(path.join(BASE, "secret.mjs"), 'export function get() {\\n\\treturn "S";\\n}\\n');`,
	`writeFileSync(path.join(BASE, "viahelper.mjs"), ['import { read as topRead } from "../lib/top.mjs";', "export async function read() {", "\\treturn topRead();", "}", ""].join("\\n"));`,
	`writeFileSync(path.join(root, "lib", "top.mjs"), [SELF, "let answer;", "try {", "\\tanswer = await self.secret.get();", "} catch (error) {", "\\tanswer = error?.code ?? String(error);", "}", "globalThis.__log.push(answer);", "export async function read() {", "\\treturn self.secret.get();", "}", ""].join("\\n"));`,
	`writeFileSync(path.join(MOUNT, "q", "w.mjs"), ['import "../../lib/top.mjs";', "const gate = globalThis.__gate;", "if (gate) {", "\\tgate.entered();", "\\tawait gate.open;", "}", "export function f() {", "\\treturn true;", "}", ""].join("\\n"));`,
	`const leaf = (api) => api.viahelper.read().catch((error) => error?.code ?? String(error));`,
	`const take = () => globalThis.__log.splice(0);`,
	`globalThis.__log = [];`,
	`const api = await slothlet({ base: BASE, runtime, mode, helpers, silent: true, permissions });`,
	`const result = {};`,
	`let release = () => {};`,
	`try {`,
	`\tresult.leaf = await leaf(api);`,
	`\tresult.first = take();`,
	`\tlet entered;`,
	`\tconst held = new Promise((resolve) => (entered = resolve));`,
	`\tglobalThis.__gate = { entered, open: new Promise((resolve) => (release = resolve)) };`,
	`\tconst load = (async () => {`,
	`\t\tawait api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });`,
	`\t\tawait api.mnt.q.w.f();`,
	`\t})();`,
	`\tawait held;`,
	`\tresult.held = await leaf(api);`,
	`\trelease();`,
	`\tawait load;`,
	`\tdelete globalThis.__gate;`,
	`\tresult.add = take();`,
	`\tawait api.slothlet.reload();`,
	`\tresult.reloaded = await leaf(api);`,
	`\tawait api.mnt.q.w.f();`,
	`\tresult.reload = take();`,
	`} finally {`,
	`\trelease();`,
	`\tdelete globalThis.__gate;`,
	`\tawait api.slothlet.shutdown();`,
	`\trmSync(root, { recursive: true, force: true });`,
	`}`,
	`process.stdout.write("RESULT " + JSON.stringify(result) + "\\n");`,
	``
].join("\n");

/**
 * Runs one row's steps in a Node process of its own.
 * @param {{ helpers: string, runtime: string, mode: string, permissions: object }} row - The row.
 * @returns {{ leaf: string, first: string[], held: string, add: string[], reloaded: string, reload: string[] }} What each step answered.
 */
function runChild({ helpers, runtime, mode, permissions }) {
	const root = path.join(CHILD_ROOT, `${helpers}-${runtime}-${mode}`);
	const child = spawnSync(
		process.execPath,
		["--conditions=slothlet-dev", "--input-type=module", "-e", CHILD, JSON.stringify([root, runtime, mode, helpers, permissions])],
		{ cwd: process.cwd(), encoding: "utf8", timeout: 120000 }
	);
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

describe.each(rows)(
	"a helper's own top level, whichever copy evaluates, in a process of its own > helpers $helpers / $runtime / $mode / permissions $name",
	(row) => {
		let result;

		beforeAll(() => {
			result = runChild(row);
		});

		afterAll(() => {
			rmSync(CHILD_ROOT, { recursive: true, force: true });
		});

		it("is refused on the first load, and the leaf calling the helper reads its own self", () => {
			expect(result.first).toEqual([REFUSED]);
			expect(result.leaf).toBe("S");
		});

		it("is refused when a mount's file loads its copy, while the leaf called meanwhile reads its own self", () => {
			// One copy per instance: the mount's file imports the copy that already evaluated, so nothing runs again.
			expect(result.add).toEqual(row.helpers === "module" ? [REFUSED] : []);
			expect(result.held).toBe("S");
		});

		it("is refused for every copy a full reload evaluates, and the leaf reads its own self after it", () => {
			expect(result.reload).toEqual(row.helpers === "module" ? [REFUSED, REFUSED] : [REFUSED]);
			expect(result.reloaded).toBe("S");
		});
	}
);

const STATE = Symbol.for("@cldmv/slothlet.instanceImports");
const ROOT = path.join(process.cwd(), "tmp", "top-level-self-helper-copies");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const LIB = path.join(ROOT, "lib");
const VIAHELPER = path.join(BASE, "viahelper.mjs");
const TOP = path.join(LIB, "top.mjs");
const W = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletHelperCopiesLog";
const GATE = "__slothletHelperCopiesGate";

const SELF = `import { self } from "@cldmv/slothlet/runtime";`;

const TOP_SOURCE = [
	SELF,
	`let answer;`,
	`try {`,
	`\tanswer = await self.secret.get();`,
	`} catch (error) {`,
	`\tanswer = error?.code ?? String(error);`,
	`}`,
	`globalThis.${LOG}.push(answer);`,
	`export async function read() {`,
	`\treturn self.secret.get();`,
	`}`,
	``
].join("\n");

const VIAHELPER_SOURCE = [
	`import { read as topRead } from "../lib/top.mjs";`,
	`export async function read() {`,
	`\treturn topRead();`,
	`}`,
	``
].join("\n");

const W_SOURCE = [
	`import "../../lib/top.mjs";`,
	`const gate = globalThis.${GATE};`,
	`if (gate) {`,
	`\tgate.entered();`,
	`\tawait gate.open;`,
	`}`,
	`export function f() {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

const inProcessRows = [];
for (const helpers of ["module", "instance"]) {
	for (const runtime of ["async", "live"]) {
		for (const mode of ["eager", "lazy"]) inProcessRows.push({ helpers, runtime, mode });
	}
}

describe.each(inProcessRows)(
	"a helper's own top level, with the import record seeded > helpers $helpers / $runtime / $mode",
	({ helpers, runtime, mode }) => {
		let api;
		let release = () => {};

		afterEach(async () => {
			release();
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[GATE];
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		/**
		 * Writes the fixture, builds the instance, loads `viahelper.mjs`, and records that it and `q/w.mjs` import the
		 * helper, as slothlet's Node loader hooks record it.
		 * @returns {Promise<void>}
		 */
		async function build() {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(W), { recursive: true });
			mkdirSync(LIB, { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(VIAHELPER, VIAHELPER_SOURCE);
			writeFileSync(TOP, TOP_SOURCE);
			writeFileSync(W, W_SOURCE);
			globalThis[LOG] = [];
			api = await slothlet({ base: BASE, runtime, mode, helpers, silent: true, permissions: { mode: "on", rules: [] } });
			expect(await api.viahelper.read()).toBe("S");
			const id = api.slothlet.instance.id;
			globalThis[STATE].recordImports(id, VIAHELPER, [TOP]);
			globalThis[STATE].recordImports(id, W, [TOP]);
			globalThis[LOG] = [];
		}

		/**
		 * Mounts the module and starts loading `q/w.mjs`, held at its gate.
		 * @returns {Promise<{ load: Promise<void> }>} The load, once the file is held (wrapped, so the held load is not awaited).
		 */
		async function holdW() {
			let entered;
			const held = new Promise((resolve) => (entered = resolve));
			globalThis[GATE] = { entered, open: new Promise((resolve) => (release = resolve)) };
			const load = (async () => {
				await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
				await api.mnt.q.w.f();
			})();
			await held;
			return { load };
		}

		it("a leaf the host calls while a file importing the helper loads reads its own self through the helper", async () => {
			await build();
			const { load } = await holdW();
			let answer;
			try {
				answer = await api.viahelper.read();
			} catch (error) {
				answer = error?.code ?? String(error);
			}
			release();
			await load;
			expect(answer).toBe("S");
		});

		it("the copy a mount's file loads is refused at its own top level", async () => {
			await build();
			release = () => {};
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
			// One copy per instance: the mount's file imports the copy that already evaluated, so nothing runs again.
			expect(globalThis[LOG]).toEqual(helpers === "module" ? [REFUSED] : []);
		});
	}
);

const LEAF_ROOT = path.join(process.cwd(), "tmp", "top-level-self-old-leaf-copy");
const LEAF_BASE = path.join(LEAF_ROOT, "api");
const LEAF_LOG = "__slothletOldLeafCopyLog";

const LEAF_SOURCE = [
	`const { self } = require("@cldmv/slothlet/runtime");`,
	`const record = globalThis.${LEAF_LOG};`,
	`if (globalThis.__slothletOldLeafCopy) {`,
	// The new copy's top level calls the old copy's export: the old copy is a finished leaf and keeps its own `self`.
	`\tlet answer;`,
	`\ttry {`,
	`\t\tanswer = globalThis.__slothletOldLeafCopy.read();`,
	`\t} catch (error) {`,
	`\t\tanswer = error?.code ?? String(error);`,
	`\t}`,
	`\trecord.push("old-copy-read:" + answer);`,
	`}`,
	`try {`,
	`\tself.secret.get();`,
	`\trecord.push("top:S");`,
	`} catch (error) {`,
	`\trecord.push("top:" + (error?.code ?? String(error)));`,
	`}`,
	`globalThis.__slothletOldLeafCopy = module.exports;`,
	`module.exports.read = () => self.secret.get();`,
	``
].join("\n");

const leafRows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) leafRows.push({ runtime, mode });
}

describe.each(leafRows)(
	"an old copy of a CommonJS leaf its own new copy calls at its top level > $runtime / $mode",
	({ runtime, mode }) => {
		let api;

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[LEAF_LOG];
			delete globalThis.__slothletOldLeafCopy;
			rmSync(LEAF_ROOT, { recursive: true, force: true });
		});

		it("keeps its self, and the new copy's top level is refused", async () => {
			rmSync(LEAF_ROOT, { recursive: true, force: true });
			mkdirSync(LEAF_BASE, { recursive: true });
			writeFileSync(path.join(LEAF_BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(LEAF_BASE, "leaf.cjs"), LEAF_SOURCE);
			globalThis[LEAF_LOG] = [];
			api = await slothlet({ base: LEAF_BASE, runtime, mode, silent: true, permissions: { mode: "on", rules: [] } });
			await api.leaf;
			expect(await api.leaf.read()).toBe("S");
			expect(globalThis[LEAF_LOG]).toEqual([`top:${REFUSED}`]);
			globalThis[LEAF_LOG] = [];
			await api.slothlet.reload();
			expect(await api.leaf.read()).toBe("S");
			// The old copy the new copy's top level called is a finished leaf: its `self` still answers.
			expect(globalThis[LEAF_LOG]).toEqual(["old-copy-read:S", `top:${REFUSED}`]);
		});
	}
);
