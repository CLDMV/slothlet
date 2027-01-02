/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-path-normal-load.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T20:10:22-08:00 (1798258222)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload by path rebuilds what a normal load of that path builds (#1449).
 *
 * @description
 * Each layout changes files on disk, reloads one path, and compares the result with a fresh instance loaded from the
 * changed files: the fresh instance is what a normal load builds. A top-level read counter in every file shows which
 * files the reload read again (only the ones a load of that path reads), and nodes the load does not rebuild stay the
 * same objects. Eager and lazy, async and live, are all covered.
 *
 * @module tests/vitests/suites/api-manager/reload-path-normal-load
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const COUNTER = "__reloadPathNormalLoad1449";

const seen = new Set();
const CONFIGS = getMatrixConfigs().filter(({ config }) => {
	const key = `${config.mode}/${config.runtime}`;
	if (seen.has(key)) return false;
	seen.add(key);
	return true;
});

/**
 * An ES module file whose top level counts how often it is read.
 * @param {string} body - The exports.
 * @returns {{esm: string}} The file, with `$FILE` standing for its path.
 */
const esm = (body) => ({ esm: body });

/**
 * A CommonJS file whose top level counts how often it is read.
 * @param {string} body - The module body.
 * @returns {{cjs: string}} The file.
 */
const cjs = (body) => ({ cjs: body });

/**
 * The source of a file.
 * @param {string} rel - Its path below the tree.
 * @param {{esm?: string, cjs?: string}} file - The file's description.
 * @returns {string} Source text.
 */
function source(rel, file) {
	const count = `globalThis.${COUNTER} ??= {};\nglobalThis.${COUNTER}[${JSON.stringify(rel)}] = (globalThis.${COUNTER}[${JSON.stringify(rel)}] ?? 0) + 1;\n`;
	return count + (file.esm ?? file.cjs) + "\n";
}

/**
 * Write a set of files under a root; `null` removes one.
 * @param {string} root - Folder the paths are below.
 * @param {Record<string, {esm?: string, cjs?: string}|null>} files - Path to file.
 * @returns {void}
 */
function writeFiles(root, files) {
	for (const [rel, file] of Object.entries(files)) {
		const full = path.join(root, rel);
		if (file === null) {
			rmSync(full, { force: true });
			continue;
		}
		mkdirSync(path.dirname(full), { recursive: true });
		writeFileSync(full, source(rel, file));
	}
}

/**
 * Describe a node as a consumer sees it: its type, what calling it answers, and its members, below it.
 * @param {*} node - The node.
 * @param {number} [depth=0] - Depth so far.
 * @returns {Promise<object>} Plain description.
 */
async function describeNode(node, depth = 0) {
	const out = { type: typeof node };
	if (node !== null && (typeof node === "object" || typeof node === "function")) {
		if (typeof node === "function") {
			try {
				out.call = await node();
			} catch (error) {
				out.call = `threw ${error?.code ?? String(error?.message).slice(0, 40)}`;
			}
		}
		if (depth < 4) {
			out.members = {};
			for (const key of Object.keys(node).sort()) out.members[key] = await describeNode(node[key], depth + 1);
		}
	} else {
		out.value = node;
	}
	return out;
}

/**
 * Read the value at a dotted path below a container.
 * @param {*} container - Where the path starts.
 * @param {string} dotted - The path.
 * @returns {*} The value.
 */
function at(container, dotted) {
	let node = container;
	for (const key of dotted.split(".")) node = node?.[key];
	return node;
}

/**
 * Layouts. `before` files are loaded, `after` files are written over them (null removes), then `path` is reloaded.
 * `outside` files change on disk too but are not part of the unit, so the reload must not read them. `reread` lists the files a normal load of the path reads; `same` the nodes (below the container) that keep their
 * object across the reload in every mode; `rebuilt` nodes the load rebuilds that keep their object, in both modes;
 * `swapped` nodes whose kind the reload changes, so their object is a new one.
 */
const LAYOUTS = [
	{
		id: "L1 a folder",
		before: {
			"d1/top.mjs": esm('export function top() { return "t1"; }'),
			"d1/sib/s.mjs": esm('export function s() { return "s1"; }'),
			"d1/d2/leaf.mjs": esm('export function run() { return "v1"; }')
		},
		after: { "d1/d2/leaf.mjs": esm('export function run() { return "v2"; }') },
		outside: { "d1/top.mjs": esm('export function top() { return "t2"; }') },
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2/leaf.mjs"],
		same: ["d1", "d1.top", "d1.sib", "d1.sib.s"],
		rebuilt: ["d1.d2", "d1.d2.leaf", "d1.d2.leaf.run"],
		stale: { "d1.top": "t1" }
	},
	{
		id: "L2 a self-named file gains a default export (namespace to callable)",
		before: {
			"d1/d2/d2.mjs": esm('export function add() { return "add1"; }'),
			"d1/d2/other.mjs": esm('export function o() { return "o1"; }'),
			"d1/x.mjs": esm('export function x() { return "x1"; }')
		},
		after: {
			"d1/d2/d2.mjs": esm('export default function d2() { return "d2fn"; }\nexport function add() { return "add2"; }')
		},
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2/d2.mjs", "d1/d2/other.mjs"],
		same: ["d1", "d1.x"],
		rebuilt: ["d1.d2.other"],
		swapped: ["d1.d2"]
	},
	{
		id: "L2b the default export goes away (callable to namespace)",
		before: {
			"d1/d2/d2.mjs": esm('export default function d2() { return "d2fn"; }\nexport function add() { return "add1"; }'),
			"d1/d2/other.mjs": esm('export function o() { return "o1"; }'),
			"d1/x.mjs": esm('export function x() { return "x1"; }')
		},
		after: { "d1/d2/d2.mjs": esm('export function add() { return "add2"; }') },
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2/d2.mjs", "d1/d2/other.mjs"],
		same: ["d1", "d1.x"],
		swapped: ["d1.d2"]
	},
	{
		id: "L3 a file and a folder share a name",
		before: {
			"d1/d2.mjs": esm('export default function d2() { return "file1"; }\nexport function f() { return "f1"; }'),
			"d1/d2/x.mjs": esm('export function x() { return "x1"; }'),
			"d1/y.mjs": esm('export function y() { return "y1"; }')
		},
		after: { "d1/d2.mjs": esm('export default function d2() { return "file2"; }\nexport function f() { return "f2"; }') },
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2.mjs", "d1/d2/x.mjs"],
		same: ["d1", "d1.y"]
	},
	{
		id: "L4 a single-file folder stops flattening",
		before: {
			"d1/d2/only.mjs": esm('export default function only() { return "only1"; }'),
			"d1/x.mjs": esm('export function x() { return "x1"; }')
		},
		after: { "d1/d2/more.mjs": esm('export function m() { return "m1"; }') },
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2/only.mjs", "d1/d2/more.mjs"],
		same: ["d1", "d1.x"],
		swapped: ["d1.d2"]
	},
	{
		id: "L4b flattening starts (the folder drops to one file)",
		before: {
			"d1/d2/only.mjs": esm('export default function only() { return "only1"; }'),
			"d1/d2/more.mjs": esm('export function m() { return "m1"; }'),
			"d1/x.mjs": esm('export function x() { return "x1"; }')
		},
		after: { "d1/d2/more.mjs": null },
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2/only.mjs"],
		same: ["d1", "d1.x"],
		swapped: ["d1.d2"]
	},
	{
		id: "L5 generic index promotion stops",
		before: {
			"d1/d2/index.mjs": esm('export function go() { return "go1"; }'),
			"d1/x.mjs": esm('export function x() { return "x1"; }')
		},
		after: { "d1/d2/index.mjs": esm('export function go() { return "go2"; }\nexport function stop() { return "stop"; }') },
		path: "d1.d2",
		observe: ["d1"],
		reread: ["d1/d2/index.mjs"],
		same: ["d1", "d1.x"]
	},
	{
		id: "L6 a file; its folder's other files come along",
		before: {
			"d1/a.mjs": esm('export function a() { return "a1"; }'),
			"d1/b.mjs": esm('export function b() { return "b1"; }'),
			"d1/sub/c.mjs": esm('export function c() { return "c1"; }')
		},
		after: { "d1/a.mjs": esm('export function a() { return "a2"; }') },
		outside: { "d1/sub/c.mjs": esm('export function c() { return "c2"; }') },
		path: "d1.a",
		observe: ["d1"],
		reread: ["d1/a.mjs", "d1/b.mjs"],
		same: ["d1.sub", "d1.sub.c"],
		rebuilt: ["d1", "d1.b"],
		stale: { "d1.sub.c": "c1" }
	},
	{
		id: "L6b a file's default export makes its folder callable",
		before: {
			"d1/d2/f.mjs": esm('export function f() { return "f1"; }'),
			"d1/d2/g.mjs": esm('export function g() { return "g1"; }'),
			"d1/top.mjs": esm('export function top() { return "t1"; }')
		},
		after: { "d1/d2/f.mjs": esm('export default function f() { return "fdef"; }'), "d1/d2/g.mjs": null },
		path: "d1.d2.f",
		observe: ["d1"],
		reread: ["d1/d2/f.mjs"],
		same: ["d1", "d1.top"],
		swapped: ["d1.d2"]
	},
	{
		id: "L7 an mjs and a cjs file share a name",
		before: {
			"d1/k.mjs": esm('export function a() { return "a1"; }'),
			"d1/k.cjs": cjs('module.exports = { b() { return "b1"; } };'),
			"d1/n.mjs": esm('export function n() { return "n1"; }')
		},
		after: { "d1/k.cjs": cjs('module.exports = { b() { return "b2"; } };') },
		path: "d1.k",
		observe: ["d1"],
		reread: ["d1/k.mjs", "d1/k.cjs", "d1/n.mjs"],
		rebuilt: ["d1", "d1.n"]
	},
	{
		id: "L8 the root module, root files",
		before: {
			"r1.mjs": esm('export function r1() { return "r1a"; }'),
			"r2.mjs": esm('export function r2() { return "r2a"; }'),
			"f/q.mjs": esm('export function q() { return "q1"; }')
		},
		after: { "r1.mjs": esm('export function r1() { return "r1b"; }') },
		outside: { "f/q.mjs": esm('export function q() { return "q2"; }') },
		path: "r1",
		rootOnly: true,
		observe: ["r1", "r2", "f"],
		reread: ["r1.mjs", "r2.mjs"],
		same: ["f", "f.q"],
		rebuilt: ["r2"],
		stale: { "f.q": "q1" }
	},
	{
		id: "L9 an api.add mount (Rule 13 same-named folder)",
		before: {
			"info.mjs": esm('export function info() { return "i1"; }'),
			"m/nested.mjs": esm('export function nested() { return "n1"; }'),
			"other/o.mjs": esm('export function o() { return "o1"; }')
		},
		after: { "info.mjs": esm('export function info() { return "i2"; }') },
		outside: { "other/o.mjs": esm('export function o() { return "o2"; }') },
		path: "info",
		mountOnly: true,
		observe: ["info", "nested", "other"],
		reread: ["info.mjs", "m/nested.mjs"],
		same: ["other", "other.o"],
		stale: { "other.o": "o1" }
	}
];

for (const { config, name } of CONFIGS) {
	for (const layout of LAYOUTS) {
		for (const shape of layout.rootOnly ? ["root"] : layout.mountOnly ? ["mount"] : ["root", "mount"]) {
			describe(`reload by path rebuilds what a load of it builds (#1449) - ${layout.id} - ${shape} - ${name}`, () => {
				const instances = [];
				const roots = [];

				afterEach(async () => {
					for (const instance of instances.splice(0)) await instance.shutdown();
					for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
				});

				/**
				 * Build an instance over the layout's files.
				 * @param {Record<string, object|null>} files - The files.
				 * @returns {Promise<{api: object, host: object, root: string}>} The instance, its container and the files' folder.
				 */
				async function build(files) {
					const root = makeTestTmpDirSync("reload-path-normal-load");
					roots.push(root);
					mkdirSync(path.join(root, "tree"), { recursive: true });
					mkdirSync(path.join(root, "base"), { recursive: true });
					writeFiles(path.join(root, "tree"), files);
					if (shape === "root") writeFiles(path.join(root, "base"), files);
					else writeFiles(path.join(root, "base"), { "baseonly.mjs": esm('export function baseonly() { return "b"; }') });
					const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
					const api = await slothlet({ ...config, base: path.join(root, "base"), silent: true, api: apiConfig });
					instances.push(api);
					if (shape === "mount") await api.slothlet.api.add("m", path.join(root, "tree"), { id: "tree-mod" });
					return { api, host: shape === "mount" ? api.m : api, root: path.join(root, shape === "mount" ? "tree" : "base") };
				}

				const reloadPath = () => (shape === "mount" ? `m.${layout.path}` : layout.path);

				it("reads only the files a load of the path reads, and matches a fresh load", async () => {
					const { api, root } = await build(layout.before);
					for (const key of layout.observe) await describeNode(at(shape === "mount" ? api.m : api, key));
					writeFiles(root, layout.after);
					writeFiles(root, layout.outside ?? {});
					globalThis[COUNTER] = {};
					await api.slothlet.api.reload(reloadPath());
					const after = shape === "mount" ? api.m : api;
					const reloaded = {};
					// Read once to load what a lazy instance has not loaded, then describe what is loaded, as for the fresh one.
					for (const key of layout.observe) await describeNode(at(after, key));
					for (const key of layout.observe) reloaded[key] = await describeNode(at(after, key));
					const readInWalk = Object.keys(globalThis[COUNTER] ?? {}).sort();

					const merged = { ...layout.before };
					for (const [rel, file] of Object.entries(layout.after)) {
						if (file === null) delete merged[rel];
						else merged[rel] = file;
					}
					const fresh = await build(merged);
					const freshHost = shape === "mount" ? fresh.api.m : fresh.api;
					const expected = {};
					for (const key of layout.observe) await describeNode(at(freshHost, key));
					for (const key of layout.observe) expected[key] = await describeNode(at(freshHost, key));
					expect(reloaded).toEqual(expected);
					// What the reload read: only the unit's files. A lazy load reads a file when something first reads it, so
					// the walk above is part of the answer there.
					expect(readInWalk).toEqual([...layout.reread].sort());
				});

				it("leaves the nodes outside the unit as they are, and keeps what they were built from", async () => {
					const { api, root } = await build(layout.before);
					const host = shape === "mount" ? api.m : api;
					for (const key of layout.observe) await describeNode(at(host, key));
					const held = {};
					for (const key of [...(layout.same ?? []), ...(layout.rebuilt ?? []), ...(layout.swapped ?? [])]) held[key] = at(host, key);
					writeFiles(root, layout.after);
					writeFiles(root, layout.outside ?? {});
					await api.slothlet.api.reload(reloadPath());
					const after = shape === "mount" ? api.m : api;
					// A lazy node a reload reset is the node it loads as, once it has loaded.
					for (const key of layout.observe) await describeNode(at(after, key));
					for (const key of layout.same ?? []) expect(at(after, key), `${key} is the same object`).toBe(held[key]);
					// The nodes the unit rebuilds stay the same objects in eager mode. In lazy mode a node a reload reset is the node
					// again when its folder loads only once #1446 lands, so that identity is not asserted here.
					if (config.mode === "eager") {
						for (const key of layout.rebuilt ?? []) expect(at(after, key), `${key} is the same object`).toBe(held[key]);
					}
					for (const key of layout.swapped ?? []) expect(at(after, key), `${key} is a new object`).not.toBe(held[key]);
					for (const [key, value] of Object.entries(layout.stale ?? {})) {
						const node = at(after, key);
						const answer = typeof node === "function" ? await node() : node;
						expect(answer, `${key} still answers with the code it was loaded with`).toBe(value);
					}
				});
			});
		}
	}
}

// #1902: the fault the reload-by-path rebuild caused, one row, asserting the answer next gives. The exported-`name`
// case was checked against next and is wrong there too, so it is not this PR's fault and has no row here.
for (const { config, name } of CONFIGS) {
	describe(`a reload by path keeps what a lost function takes with it (#1902) - ${name}`, () => {
		const instances = [];
		const roots = [];

		afterEach(async () => {
			for (const instance of instances.splice(0)) await instance.shutdown();
			for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
		});

		/**
		 * Build a root-shape instance over the files.
		 * @param {Record<string, {esm?: string}|null>} files - The files.
		 * @returns {Promise<{api: object, root: string}>} The instance and the files' folder.
		 */
		async function build(files) {
			const root = makeTestTmpDirSync("reload-path-normal-load");
			roots.push(root);
			writeFiles(root, files);
			const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
			const api = await slothlet({ ...config, base: root, silent: true, api: apiConfig });
			instances.push(api);
			return { api, root };
		}

		it("reads a node rebuilt on an object shell as closed after a freeze, inside a run (B)", async () => {
			const { api, root } = await build({
				"d1/d2/d2.mjs": esm('export default function d2() { return 1; }\nexport function add() { return "a1"; }\n'),
				"d1/d2/other.mjs": esm('export function o() { return "o"; }\n')
			});
			await api.d1;
			await api.d1.d2;
			await api.d1.d2.other.o();
			writeFiles(root, { "d1/d2/d2.mjs": esm('export function add() { return "a2"; }\n') });
			await api.slothlet.api.reload("d1.d2");
			await api.d1.d2;
			await api.d1.d2.other.o();
			Object.freeze(api.d1.d2);
			await api.slothlet.context.run.self({}, (view) => {
				expect(Object.isExtensible(view.d1.d2)).toBe(false);
				expect(Object.getOwnPropertyDescriptor(view.d1.d2, "add")?.configurable).toBe(false);
			});
		});
	});
}

// A lazy reload by path of a file reads the files of its folder while it rebuilds, but answers with its nodes
// un-materialized: the failure a read meets waits for the next access, and a shutdown() that overtakes the load
// leaves the reload resolving with no file run.
for (const { config, name } of CONFIGS.filter(({ config }) => config.mode === "lazy")) {
	describe(`a lazy reload by path and the load it makes (#1449) - ${name}`, () => {
		const instances = [];
		const roots = [];

		afterEach(async () => {
			for (const instance of instances.splice(0)) await instance.shutdown();
			for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
		});

		/**
		 * Build an instance over a folder that holds a file and a subfolder, with the file loaded.
		 * @returns {Promise<{api: object, root: string}>} The instance and the files' folder.
		 */
		async function build() {
			const root = makeTestTmpDirSync("reload-path-normal-load");
			roots.push(root);
			writeFiles(root, {
				"d1/a.mjs": esm('export function a() { return "a1"; }'),
				"d1/sub/c.mjs": esm('export function c() { return "c1"; }')
			});
			const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
			const api = await slothlet({ ...config, base: root, silent: true, api: apiConfig });
			await api.d1.a();
			return { api, root };
		}

		it("runs no file and rejects when shutdown() overtakes it", async () => {
			const { api } = await build();
			const reloading = expect(api.slothlet.api.reload("d1.a")).rejects.toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
			await api.slothlet.shutdown();
			globalThis[COUNTER] = {};
			await reloading;
			for (let turn = 0; turn < 100; turn++) await new Promise((resolve) => setImmediate(resolve));
			expect(globalThis[COUNTER]).toEqual({});
		});

		it("the load failure waits for the next access", async () => {
			const { api, root } = await build();
			instances.push(api);
			writeFiles(root, { "d1/a.mjs": esm('throw new Error("boom1449");') });
			// A lazy reload by path resolves as on next: it loads no file, so the failure is not the reload's
			// answer — the next access to the file's node rejects with the load's error (#1449).
			await expect(api.slothlet.api.reload("d1.a")).resolves.toBeUndefined();
			await expect(api.d1.a()).rejects.toThrow(/boom1449/);
		});
	});
}
