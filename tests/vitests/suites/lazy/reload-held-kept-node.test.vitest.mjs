/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-held-kept-node.test.vitest.mjs
 *	@Date: 2026-12-27T23:58:22-08:00 (1798444702)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T11:46:24-08:00 (1798487184)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference held across a reload is the node a read gives afterwards, in lazy mode as in eager (#1446).
 *
 * @description
 * Each row makes the same steps on a lazy instance and on an eager one, over copies of the same files, and expects the
 * lazy instance to answer as the eager one: whether the held reference is the node a read gives, and what it answers.
 *
 * @module tests/vitests/suites/lazy/reload-held-kept-node
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const FILES = (v) => ({
	"ns/fn.mjs": `export function run() {\n\treturn "${v}";\n}\nrun.tag = () => "${v}";\n`,
	"ns/def.mjs": `export default function def() {\n\treturn "${v}";\n}\n`,
	"ns/own/own.mjs": `export function own() {\n\treturn "${v}";\n}\n`,
	"ns/data.mjs": `export const obj = { mark: "${v}", deep: { mark: "${v}" } };\nexport const list = ["${v}"];\nexport const prox = new Proxy({ mark: "${v}" }, {});\nclass Box {\n\tread() {\n\t\treturn "${v}";\n\t}\n}\nexport const inst = new Box();\n`,
	"ns/sub/leaf.mjs": `export function read() {\n\treturn "${v}";\n}\n`,
	"ns/sub/two.mjs": `export const two = "${v}";\n`,
	"ns/one/only.mjs": `export const only = "${v}";\nexport const more = "${v}";\n`
});

/** Each held node: the file that is reloaded on its own, how it is read, and what it answers. */
const HELD = {
	"function export": ["ns.fn", (at) => at.ns.fn.run, (held) => held()],
	"member of a function": ["ns.fn", (at) => at.ns.fn.run.tag, (held) => held()],
	"default function": ["ns.def", (at) => at.ns.def, (held) => held()],
	"self-named function": ["ns.own", (at) => at.ns.own, (held) => held()],
	object: ["ns.data", (at) => at.ns.data.obj, (held) => held.mark],
	"object two levels down": ["ns.data", (at) => at.ns.data.obj.deep, (held) => held.mark],
	array: ["ns.data", (at) => at.ns.data.list, (held) => held[0]],
	"module's Proxy": ["ns.data", (at) => at.ns.data.prox, (held) => held.mark],
	"class instance": ["ns.data", (at) => at.ns.data.inst, (held) => held.read()],
	file: ["ns.data", (at) => at.ns.data, (held) => held.obj.mark],
	folder: ["ns", (at) => at.ns, (held) => held.data.obj.mark],
	"folder in a folder": ["ns.sub", (at) => at.ns.sub, (held) => held.leaf.read()],
	"file in a subfolder": ["ns.sub.leaf", (at) => at.ns.sub.leaf, (held) => held.read()],
	"only file of a folder": ["ns.one.only", (at) => at.ns.one, (held) => held.more]
};

/** What a reload is called with, from the file that holds the node. */
const RELOADS = {
	"the file": (file) => [`pkg.${file}`],
	"the folder": () => ["pkg.ns"],
	"everything": () => ["."],
	"the module id": () => ["held-kept"],
	"everything, three times with nothing read between": () => [".", ".", "."],
	"the folder and a file at once": () => [["pkg.ns", "pkg.ns.data"]]
};

/**
 * Read a value, or name what reading it threw.
 * @param {Function} step - The read.
 * @returns {Promise<*>} The answer.
 */
async function answer(step) {
	try {
		return await step();
	} catch (error) {
		return `ERR:${error?.code ?? error?.constructor?.name}`;
	}
}

/**
 * Load every file of the mounted module.
 * @param {object} api - The instance.
 * @returns {Promise<void>}
 */
async function load(api) {
	for (const read of [
		() => api.pkg.ns,
		() => api.pkg.ns.fn,
		() => api.pkg.ns.def,
		() => api.pkg.ns.own,
		() => api.pkg.ns.data,
		() => api.pkg.ns.sub,
		() => api.pkg.ns.sub.leaf,
		() => api.pkg.ns.one
	])
		await read();
}

describe.each(["async", "live"])("a node held across a reload, lazy as eager (#1446) > %s", (runtime) => {
	let opened = [];
	const roots = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
		for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
	});

	/**
	 * Write the files of one version under a folder.
	 * @param {string} dir - The folder.
	 * @param {string} version - The version.
	 * @returns {void}
	 */
	function write(dir, version) {
		for (const [file, source] of Object.entries(FILES(version))) {
			mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
			writeFileSync(path.join(dir, file), source);
		}
	}

	/**
	 * Build an instance with the files mounted at `pkg`.
	 * @param {string} mode - The mode.
	 * @returns {Promise<{api: object, dir: string}>} The instance and the mounted folder.
	 */
	async function open(mode) {
		const root = makeTestTmpDirSync("reload-held-kept-node");
		roots.push(root);
		const dir = path.join(root, "pkg");
		mkdirSync(path.join(root, "base", "rf"), { recursive: true });
		writeFileSync(path.join(root, "base", "rf", "m.mjs"), `export function read() {\n\treturn "1";\n}\n`);
		writeFileSync(path.join(root, "base", "rf", "o.mjs"), "export const o = 1;\n");
		write(dir, "1");
		const api = await slothlet({ base: path.join(root, "base"), mode, runtime, silent: true });
		opened.push(api);
		await api.slothlet.api.add("pkg", dir, { id: "held-kept" });
		return { api, dir, root };
	}

	for (const [kind, targets] of Object.entries(RELOADS)) {
		it(`each held node is the node a read gives, reload of ${kind}`, async () => {
			const got = {};
			const want = {};
			for (const [name, [file, get, ask]] of Object.entries(HELD)) {
				for (const [mode, out] of [
					["lazy", got],
					["eager", want]
				]) {
					const { api, dir } = await open(mode);
					await load(api);
					const held = get(api.pkg);
					await answer(() => ask(held));
					write(dir, "2");
					for (const target of targets(file)) {
						if (Array.isArray(target)) await Promise.all(target.map((one) => api.slothlet.api.reload(one)));
						else await api.slothlet.api.reload(target);
					}
					await load(api);
					out[name] = [held === get(api.pkg), await answer(() => ask(held))];
				}
			}
			expect(got).toEqual(want);
		});
	}

	it("a held object and a written node's function answer as eager's after a reload and a removal", async () => {
		const out = [];
		for (const mode of ["lazy", "eager"]) {
			const { api, dir } = await open(mode);
			await load(api);
			const held = api.pkg.ns.data.obj;
			api.pkg.ns.data.written = { q: () => "q" };
			const q = api.pkg.ns.data.written.q;
			write(dir, "2");
			await api.slothlet.api.reload("pkg.ns");
			// Lazy: the folder is awaited before what it holds is read.
			await load(api);
			await api.slothlet.api.remove("pkg.ns.data");
			out.push([await answer(() => held.mark), await answer(() => q())]);
		}
		expect(out[0]).toEqual(out[1]);
	});

	// A held reference follows the reload (the row above it holds that), and the removal then takes the node:
	// "A write held by reference dies with its module, by path and by id, eager and lazy (as #1795). Do not build
	// 'keeps answering'." (user, 2026-12-24, files/1603-round2.md) - the ruled shape #retireNode implements (#1603):
	// every node under the removed path is retired, so the read answers undefined in both modes.
	for (const [mode, expected] of [
		["lazy", undefined],
		["eager", undefined]
	]) {
		for (const removed of ["pkg.ns.data", "pkg.ns"]) {
			it(`${mode}: a removal right after a reload leaves no content from before the reload: ${removed}`, async () => {
				const { api, dir } = await open(mode);
				await load(api);
				const held = api.pkg.ns.data.obj;
				write(dir, "2");
				await api.slothlet.api.reload("pkg.ns");
				await api.slothlet.api.remove(removed);
				expect(await answer(() => held.mark)).toBe(expected);
			});
		}
	}

	it("lazy: a held member stays the member once a module mounted over its file is removed, and answers a later reload", async () => {
		const { api, dir, root } = await open("lazy");
		await load(api);
		const held = api.pkg.ns.data.obj;
		write(dir, "2");
		await api.slothlet.api.reload("pkg.ns");
		await load(api);
		mkdirSync(path.join(root, "other"), { recursive: true });
		writeFileSync(path.join(root, "other", "f.mjs"), "export const f = 1;\n");
		await api.slothlet.api.add("pkg.ns.data", path.join(root, "other"), { id: "other", collision: { force: true } });
		await api.slothlet.api.remove("other");
		await load(api);
		const same = api.pkg.ns.data.obj === held;
		write(dir, "3");
		await api.slothlet.api.reload("pkg.ns");
		await load(api);
		expect([same, held.mark]).toEqual([true, "3"]);
	});

	it("a folder of the base reloaded while its file loads answers the new file afterwards", async () => {
		const { api, root } = await open("lazy");
		const early = answer(() => api.rf.m.read());
		writeFileSync(path.join(root, "base", "rf", "m.mjs"), `export function read() {\n\treturn "2";\n}\n`);
		await api.slothlet.api.reload("rf");
		await early;
		expect(await api.rf.m.read()).toBe("2");
	});
});
