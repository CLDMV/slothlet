/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/write-same-value-unloaded.test.vitest.mjs
 *	@Date: 2026-12-27T22:15:12-08:00 (1798438512)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:27:56-08:00 (1798446476)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Only the value a member holds is "the same value": a write over something not loaded yet lands, a write
 * inside a run of the value held keeps nothing over a reload of what reached the instance, and a function or class
 * written back follows its file.
 * @module tests/vitests/suites/lifecycle/write-same-value-unloaded
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const RUNTIMES = ["async", "live"];
const CONFIGS = ["eager", "lazy"].flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));
/** A module that writes one path, with a value or with what another path holds. */
const WRITER = [
	'import { self } from "@cldmv/slothlet/runtime";',
	'const holder = (p) => p.split(".").slice(0, -1).reduce((node, key) => node[key], self);',
	'const last = (p) => p.split(".").pop();',
	"export function put(to, value) {",
	"	holder(to)[last(to)] = value;",
	"}",
	"export function copy(to, from) {",
	"	holder(to)[last(to)] = holder(from)[last(from)];",
	"}",
	""
].join("\n");

/**
 * The object holding a member, and the member's name.
 * @param {object} root - `api` or a run's view.
 * @param {string} at - The member's path.
 * @returns {[object, string]} The holder and the key.
 */
function holderOf(root, at) {
	const keys = at.split(".");
	const last = keys.pop();
	return [keys.reduce((node, key) => node[key], root), last];
}

const WRITERS = [
	[
		"the host",
		(api, to, write) => {
			const [holder, key] = holderOf(api, to);
			if (write.from) {
				const [other, name] = holderOf(api, write.from);
				holder[key] = other[name];
			} else holder[key] = write.value;
		}
	],
	["a module", (api, to, write) => (write.from ? api.writer.copy(to, write.from) : api.writer.put(to, write.value))]
];
/** A target, what is written over it, and the file that answers there afterwards. */
const UNLOADED = [
	["a", { value: null }, null],
	["a", { value: undefined }, undefined],
	["a", { from: "c" }, "c"],
	["a", { from: "a" }, "a"],
	["top.sub", { value: null }, null],
	["top.sub", { value: undefined }, undefined],
	["top.sub", { from: "top.sub2" }, "sub2"],
	["top.sub", { from: "top.sub" }, "sub"],
	["files.nil", { value: undefined }, undefined],
	["files.undef", { value: null }, null]
];
const CASES = UNLOADED.flatMap(([to, write, answer]) =>
	WRITERS.map(([writer, run]) => [to, write.from ?? String(write.value), writer, write, answer, run])
);
const RUNS = [
	["a partial run", (api, fn) => api.slothlet.context.run({}, fn)],
	["a full run", (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", fn })],
	["a run's own view", (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "full", self: true, fn })]
];

let api = null;
let root = null;

/**
 * Write the files and load them.
 * @param {object} config - The mode and runtime.
 * @param {Record<string, string>} files - Each file's source.
 * @returns {Promise<(file: string, source: string) => void>} Writes a file anew.
 */
async function boot(config, files) {
	root = makeTestTmpDirSync("write-same-value-unloaded");
	const write = (file, source) => {
		mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
		writeFileSync(path.join(root, file), source);
	};
	for (const [file, source] of Object.entries(files)) write(file, source);
	api = await slothlet({ base: root, ...config, silent: true });
	return write;
}

afterEach(async () => {
	await api?.slothlet?.shutdown?.();
	api = null;
	if (root) rmSync(root, { recursive: true, force: true });
	root = null;
});

describe.each(RUNTIMES)("a write over what has not loaded (lazy, %s)", (runtime) => {
	// Two files to a folder, so that each stays a folder.
	const folder = (at, name) => ({
		[`${at}/m.mjs`]: `export function who() { return "${name}"; }\n`,
		[`${at}/n.mjs`]: "export const n = 1;\n"
	});
	const FILES = {
		...folder("a", "a"),
		...folder("c", "c"),
		...folder("top/sub", "sub"),
		...folder("top/sub2", "sub2"),
		"top/keep.mjs": "export const k = 1;\n",
		"files/nil.mjs": "export default null;\n",
		"files/undef.mjs": "export default undefined;\n",
		"files/keep.mjs": "export const k = 1;\n",
		"writer.mjs": WRITER
	};

	it.each(CASES)("%s written %s by %s lands", async (to, _what, _writer, write, answer, run) => {
		await boot({ mode: "lazy", runtime }, FILES);
		// The holders load; the member written stays unloaded.
		await api.top.keep?.k;
		await api.files.keep?.k;
		await run(api, to, write);
		const [holder, key] = holderOf(api, to);
		if (typeof answer === "string") expect(await holder[key].m.who()).toBe(answer);
		else expect(holder[key]).toBe(answer);
	});
});

describe.each(CONFIGS)("the value held, written inside a run ($mode, $runtime)", (config) => {
	it.each(RUNS)("follows the file afterwards, written in %s", async (_label, inRun) => {
		const write = await boot(config, { "b.mjs": "export default 1;\n", "writer.mjs": WRITER });
		await api.b;
		await inRun(api, async (view) => {
			const own = view === undefined ? api : view;
			const held = own.b;
			own.b = held;
			await api.writer.copy("b", "b");
			expect(own.b).toBe(1);
		});
		write("b.mjs", "export default 7;\n");
		await api.slothlet.reload();
		await api.b;
		expect(api.b).toBe(7);
	});
});

describe.each(CONFIGS)("a function and a class written back at the root ($mode, $runtime)", (config) => {
	const files = (n) => ({
		"f.mjs": `export function f() { return ${n}; }\n`,
		"c.mjs": `export class c { static n() { return ${n}; } }\n`,
		"writer.mjs": WRITER
	});

	it.each([
		["f", (member) => member()],
		["c", (member) => member.n()]
	])("%s follows its file and announces nothing", async (name, call) => {
		const write = await boot(config, files(1));
		expect(await call(api[name])).toBe(1);
		let events = 0;
		api.slothlet.lifecycle.on("impl:changed", () => events++);
		api.slothlet.lifecycle.on("impl:created", () => events++);
		const held = api[name];
		api[name] = held;
		await api.writer.copy(name, name);
		expect(events).toBe(0);
		for (const [file, source] of Object.entries(files(2))) write(file, source);
		await api.slothlet.reload();
		expect(await call(api[name])).toBe(2);
	});
});

describe.each(CONFIGS)("what is more than the value held ($mode, $runtime)", (config) => {
	it.each(WRITERS)("another member's node over one shared function takes its place, written by %s", async (_writer, run) => {
		root = makeTestTmpDirSync("write-same-value-shared");
		const write = (file, source) => {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			writeFileSync(path.join(root, file), source);
		};
		write("shared.mjs", "export default function f() {}\n");
		for (const name of ["a", "b"]) write(`api/ns/${name}.mjs`, 'import f from "../../shared.mjs";\nexport default f;\n');
		write("api/writer.mjs", WRITER);
		api = await slothlet({ base: path.join(root, "api"), ...config, silent: true });
		await api.ns.a?.();
		await api.ns.b?.();
		expect(api.ns.a === api.ns.b).toBe(false);
		await run(api, "ns.a", { from: "ns.b" });
		expect(api.ns.a === api.ns.b).toBe(true);
		api.ns.b.x = 1;
		expect(api.ns.a.x).toBe(1);
	});

	it.each([
		["a Map", "new Map()", (held) => held.set("host", 1), (held) => held.has("host")],
		["a Date", "new Date(0)", (held) => held.setTime(5), (held) => held.getTime() === 5]
	])("%s changed in place and written back stays written", async (_kind, source, change, changed) => {
		const write = await boot(config, {
			"data/data.mjs": `export const cfg = { n: ${source} };\n`,
			"data/keep.mjs": "export const k = 1;\n"
		});
		await api.data.keep?.k;
		await api.data.cfg?.n;
		const held = api.data.cfg.n;
		change(held);
		api.data.cfg.n = held;
		write("data/data.mjs", `export const cfg = { n: ${source} };\nexport const edited = true;\n`);
		await api.slothlet.reload();
		await api.data.cfg?.n;
		expect(changed(api.data.cfg.n)).toBe(true);
	});

	it("a definition of the value held keeps its attributes and follows the file", async () => {
		const write = await boot(config, { "b.mjs": "export default 1;\n" });
		await api.b;
		Object.defineProperty(api, "b", { value: 1, enumerable: false });
		write("b.mjs", "export default 7;\n");
		await api.slothlet.reload();
		await api.b;
		expect(api.b).toBe(7);
		expect(Object.getOwnPropertyDescriptor(api, "b").enumerable).toBe(false);
	});
});

/** What a module's own variable holds, how the module changes it in place, and whether the change shows. */
const OWN_VALUES = [
	["an array", "[1, 2]", (v) => `${v}.push("h")`, (held) => held.includes("h")],
	["a plain object", "{ a: 1 }", (v) => `${v}.h = 1`, (held) => held.h === 1],
	["a function", "function () {}", (v) => `${v}.h = 1`, (held) => held.h === 1],
	["a Map", "new Map()", (v) => `${v}.set("h", 1)`, (held) => held.has("h")]
];

describe.each(CONFIGS)("a module's own value, changed in place ($mode, $runtime)", (config) => {
	/**
	 * A nested member and a root member over a module's own values.
	 * @param {string} source - The value's source.
	 * @param {string} change - The statement that changes `v` in place.
	 * @returns {Promise<(at: string) => unknown>} Reads a member, loading it.
	 */
	async function bootOwn(source, change) {
		root = makeTestTmpDirSync("write-same-value-own");
		const write = (file, text) => {
			mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
			writeFileSync(path.join(root, file), text);
		};
		// A default-exported function would become the api itself, so a function is the export named after its file.
		const exported = source.startsWith("function") ? "export const b = own;" : "export default own;";
		const rootFile = `import { store } from "../store.mjs";\nconst own = ${source};\nstore.own = own;\n${exported}\n`;
		const nested = [
			'import { self } from "@cldmv/slothlet/runtime";',
			`export const cfg = { l: ${source} };`,
			`export function change() {\n\tconst v = cfg.l;\n\t${change};\n}`,
			"export function put() {\n\tchange();\n\tself.d.cfg.l = cfg.l;\n}",
			""
		].join("\n");
		const writer = [
			'import { self } from "@cldmv/slothlet/runtime";',
			'import { store } from "../store.mjs";',
			`export function put() {\n\tconst v = store.own;\n\t${change};\n\tself.b = v;\n}`,
			""
		].join("\n");
		write("store.mjs", "export const store = {};\n");
		write("api/b.mjs", rootFile);
		write("api/c.mjs", writer);
		write("api/d/d.mjs", nested);
		write("api/d/keep.mjs", "export const k = 1;\n");
		api = await slothlet({ base: path.join(root, "api"), ...config, silent: true });
		return async (at) => {
			if (at === "b") return await api.b;
			await api.d.cfg?.l;
			return api.d.cfg.l;
		};
	}

	describe.each(OWN_VALUES)("%s", (kind, source, change, changed) => {
		// A reload by path of a root member does not keep an array or a Map a module wrote over it, so those have no row.
		const byPathAtRoot = kind === "an array" || kind === "a Map" ? [] : [["b", "b"]];

		it.each([["d.cfg.l", "full"], ["d.cfg.l", "d"], ["b", "full"], ...byPathAtRoot])(
			"written back at %s by the module stays after a reload (%s)",
			async (at, reload) => {
				const read = await bootOwn(source, change("v"));
				await read(at);
				await (at === "b" ? api.c.put() : api.d.put());
				await (reload === "full" ? api.slothlet.reload() : api.slothlet.api.reload(reload));
				expect(changed(await read(at))).toBe(true);
			}
		);

		it.each(["full", "d"])("changed by the module, then written back by the host: only a Map stays (%s)", async (reload) => {
			// A Map read from the api is the Map itself, so writing it back is a write; the others are the member's own node.
			const read = await bootOwn(source, change("v"));
			await read("d.cfg.l");
			await api.d.change();
			const held = api.d.cfg.l;
			api.d.cfg.l = held;
			await (reload === "full" ? api.slothlet.reload() : api.slothlet.api.reload(reload));
			expect(changed(await read("d.cfg.l"))).toBe(kind === "a Map");
		});
	});
});
