/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/write-same-value-unloaded.test.vitest.mjs
 *	@Date: 2026-12-27T22:15:12-08:00 (1798438512)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T22:14:45-08:00 (1798438485)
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
