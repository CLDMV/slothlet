/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-read-attribution.test.vitest.mjs
 *	@Date: 2026-12-28T00:30:00-08:00 (1798446600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:30:00-08:00 (1798446600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a file's top level reads, constructs and calls as the file loads is decided as the file's module
 * path (docs/PERMISSIONS.md, "File-level code has its own permission path"): the answers are the plain JavaScript ones
 * with no rule, and under a deny rule those the same code gets from a leaf of the same module after the load. A method
 * of a class instance with a private field keeps working. An earlier copy of a file keeps running as its own leaf while
 * the next copy's top level calls it, and a function a file kept before a full reload is the file's code.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` and a class `Kls`), `conf.mjs` (data) and
 * `inst.mjs` (a class instance with a `#n` field). A module mounted at `mnt` holds `q/w` (ES module or CommonJS), whose
 * module path is `mnt.q.w`. The host reads what it needs before the mount, so lazy nodes are loaded.
 * @module tests/vitests/suites/permissions/permissions-top-level-read-attribution
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-read-attribution");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const LOG = "__slothletTopLevelReadLog";
const HOST = "__slothletTopLevelReadHost";
const KEPT = "__slothletTopLevelReadKept";

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) rows.push({ runtime, mode });
}

/**
 * Source of the helper every fixture file uses: the answer of `read`, or the refusal's code.
 * @type {string}
 */
const ANSWER = [
	`const answer = async (read) => {`,
	`\ttry {`,
	`\t\treturn await read();`,
	`\t} catch (error) {`,
	`\t\treturn String(error?.code ?? error?.message);`,
	`\t}`,
	`};`
].join("\n");

const READS = {
	data: `H.conf.level`,
	getter: `H.viaGetter.level`,
	construct: `new H.secret.Kls().n`,
	has: `"level" in H.conf`,
	keys: `Object.keys(H.conf)`,
	json: `JSON.stringify(H.conf)`
};
const PLAIN = { data: 5, getter: 5, construct: 7, has: true, keys: ["level"], json: `{"level":5}` };

const READ_FILE = [
	ANSWER,
	`const probe = async () => {`,
	`\tconst H = globalThis.${HOST};`,
	`\tconst out = {};`,
	...Object.entries(READS).map(([name, read]) => `\tout.${name} = await answer(() => ${read});`),
	`\treturn out;`,
	`};`,
	`globalThis.${LOG}.push(await probe());`,
	`export async function f() {`,
	`\treturn probe();`,
	`}`,
	``
].join("\n");

const COUNTER_FILE = [
	ANSWER,
	`const probe = async () => answer(() => globalThis.${HOST}.inst.counter.inc() > 0);`,
	`globalThis.${LOG}.push(await probe());`,
	`export async function f() {`,
	`\treturn probe();`,
	`}`,
	``
].join("\n");

/**
 * Source of a file that keeps its own leaf function raw on its first load, and calls it at the top level of its next.
 * @param {string} head - How the function is declared.
 * @param {string} tail - The file's last line.
 * @returns {string} The source.
 */
const keptLeafFile = (head, tail) =>
	[
		`const H = globalThis.${HOST};`,
		`${head} f() {`,
		`\treturn H.secret.get();`,
		`}`,
		`if (globalThis.${KEPT}) {`,
		`\ttry {`,
		`\t\tglobalThis.${LOG}.push(globalThis.${KEPT}());`,
		`\t} catch (error) {`,
		`\t\tglobalThis.${LOG}.push(error.code + ":" + /caller '([^']*)'/.exec(String(error.message))?.[1]);`,
		`\t}`,
		`} else {`,
		`\tglobalThis.${KEPT} = f;`,
		`}`,
		tail,
		``
	].join("\n");

const HELD_FILE = [
	`const call = async () => globalThis.${HOST}.secret.get();`,
	`if (globalThis.${KEPT}) {`,
	`\ttry {`,
	`\t\tglobalThis.${LOG}.push(await globalThis.${KEPT}());`,
	`\t} catch (error) {`,
	`\t\tglobalThis.${LOG}.push(error.code + ":" + /caller '([^']*)'/.exec(String(error.message))?.[1]);`,
	`\t}`,
	`} else {`,
	`\tglobalThis.${KEPT} = call;`,
	`}`,
	`export function f() {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

describe.each(rows)("what a file's top level reads as it loads > $runtime / $mode", ({ runtime, mode }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.join(MOUNT, "q"), { recursive: true });
		writeFileSync(
			path.join(BASE, "secret.mjs"),
			`export function get() {\n\treturn "S";\n}\nexport class Kls {\n\tconstructor() {\n\t\tthis.n = 7;\n\t}\n}\n`
		);
		writeFileSync(path.join(BASE, "conf.mjs"), `export const level = 5;\n`);
		writeFileSync(
			path.join(BASE, "inst.mjs"),
			`class Counter {\n\t#n = 0;\n\tinc() {\n\t\treturn ++this.#n;\n\t}\n}\nexport const counter = new Counter();\n`
		);
		globalThis[LOG] = [];
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HOST];
		delete globalThis[LOG];
		delete globalThis[KEPT];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Writes the module's file, builds the instance, loads what the file reads and mounts the module at `mnt`.
	 * @param {string} name - The file's name under `mnt/q/`.
	 * @param {string} source - The file's source.
	 * @param {object|undefined} permissions - The permissions option, or undefined to leave it out.
	 * @returns {Promise<void>}
	 */
	async function build(name, source, permissions) {
		writeFileSync(path.join(MOUNT, "q", name), source);
		api = await slothlet({ base: BASE, runtime, mode, silent: true, ...(permissions ? { permissions } : {}) });
		globalThis[HOST] = api;
		Object.defineProperty(api, "viaGetter", {
			get() {
				return this.conf;
			},
			enumerable: false,
			configurable: true
		});
		expect(await api.conf.level).toBe(5);
		expect(await api.secret.get()).toBe("S");
		if (mode === "lazy") await api.inst.counter;
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
	}

	const sets = [
		{ name: "no rule", rules: [] },
		{ name: "a deny rule on the data", rules: [{ caller: "mnt.**", target: "conf.**", effect: "deny" }] },
		{ name: "a deny rule on the class", rules: [{ caller: "mnt.**", target: "secret.**", effect: "deny" }] }
	];
	it.each(sets)("answers as plain JavaScript, or as a leaf of the module does, $name", async ({ rules }) => {
		await build("w.mjs", READ_FILE, { mode: "on", rules });
		const leaf = await api.mnt.q.w.f();
		if (!rules.length) expect(leaf).toEqual(PLAIN);
		else expect(leaf).not.toEqual(PLAIN);
		expect(globalThis[LOG]).toEqual([leaf]);
	});

	const permissionSets = [
		{ name: "permissions on, no rule", permissions: { mode: "on", rules: [] } },
		{ name: "permissions off", permissions: { mode: "off" } },
		{ name: "permissions not set", permissions: undefined }
	];
	it.each(permissionSets)("calls a method that reads a private field, $name", async ({ permissions }) => {
		await build("w.mjs", COUNTER_FILE, permissions);
		const leaf = await api.mnt.q.w.f();
		expect(globalThis[LOG]).toEqual([true]);
		// With permissions on, the leaf's own call after the load fails on the private field; the top level's does not.
		if (permissions?.mode !== "on") expect(leaf).toBe(true);
	});

	const denies = [
		{ name: "no rule", denied: false },
		{ name: "a deny rule on the leaf alone", denied: true }
	];
	// Each source has a file name no other row writes: under vitest an ES module's text is remembered by its path.
	const formats = [
		{ format: "CommonJS", file: "common", extension: ".cjs", source: keptLeafFile("function", "module.exports = { f };") },
		{ format: "ES module", file: "kept", extension: ".mjs", source: keptLeafFile("export function", "") }
	];
	const keptLeaf = formats.flatMap((format) => denies.map((deny) => ({ ...deny, ...format })));
	it.each(keptLeaf)("calls an earlier $format copy's leaf function as that leaf, $name", async ({ denied, file, extension, source }) => {
		const leaf = `mnt.q.${file}.f`;
		const rules = denied ? [{ caller: leaf, target: "secret.**", effect: "deny" }] : [];
		await build(file + extension, source, { mode: "on", rules });
		// The leaf itself is refused under the deny; what the next copy's top level got from the earlier one is what is logged.
		const callLeaf = async () => {
			try {
				return await api.mnt.q[file].f();
			} catch (error) {
				return error.code;
			}
		};
		await callLeaf();
		expect(globalThis[LOG]).toEqual([]);
		await api.slothlet.api.reload("mnt-mod");
		await callLeaf();
		expect(globalThis[LOG]).toEqual([denied ? `PERMISSION_DENIED:${leaf}` : "S"]);
	});

	const kept = [
		// Async and eager, the call is refused with no rule at all: the module the function belongs to counts as removed
		// while a full reload rebuilds the tree.
		...(runtime === "async" && mode === "eager" ? [] : [{ name: "no rule", rules: [], expected: "S" }]),
		{
			name: "a deny rule on the module path",
			rules: [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }],
			expected: "PERMISSION_DENIED:mnt.q.w"
		}
	];
	it.each(kept)("calls a function kept from before a full reload as the file's code, $name", async ({ rules, expected }) => {
		await build("w.mjs", HELD_FILE, { mode: "on", rules });
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis[LOG]).toEqual([]);
		await api.slothlet.reload();
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis[LOG]).toEqual([expected]);
	});
});
