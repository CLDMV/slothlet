/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-eager-member-diff.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:09-08:00 (1798825509)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload answers each key against the fresh value: keep, replace or drop (#1427).
 *
 * @description
 * A reload walks the keys the fresh value has, in its order, then the keys the node still holds that the
 * fresh value lacks, and keeps, replaces or drops each one — nothing is cleared first. The rows hold the
 * key order, the kind table (a node is reused only when the fresh value is the same kind) and the shapes
 * beside them — frozen and closed nodes, symbols and hidden members, a dropped member that comes back, a
 * root file, a callable folder's siblings, a non-configurable member, a run open across the reload and
 * the `name`/`length` rule — against a plain-JS twin or the full reload as the reference. Eager and lazy,
 * async and live.
 *
 * @module tests/vitests/suites/lifecycle/reload-eager-member-diff
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const RELOADS = [
	["the path", (api) => api.slothlet.api.reload("ns.m")],
	["the parent", (api) => api.slothlet.api.reload("ns")],
	["everything", (api) => api.slothlet.reload()]
];

describe.each(CONFIGS)("a reload keeps, replaces or drops each member against the fresh value ($mode, $runtime)", ({ mode, runtime }) => {
	let api = null;
	let root = null;
	let fresh = 0;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Write a folder of files and load it.
	 * @param {Record<string, string>} files - File name under `ns` to source.
	 * @returns {Promise<string>} The `ns` folder's path.
	 */
	async function boot(files) {
		root = makeTestTmpDirSync("reload-eager-member-diff");
		const dir = path.join(root, "ns");
		mkdirSync(dir, { recursive: true });
		for (const [name, source] of Object.entries(files)) {
			mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
			writeFileSync(path.join(dir, name), source);
		}
		api = await slothlet({ base: root, mode, runtime, silent: true });
		await api.ns;
		return dir;
	}

	/**
	 * A freshly imported file's exports: the plain-JS answer for the file as it stands now.
	 * @param {string} dir - The folder.
	 * @param {string} name - The file.
	 * @returns {Promise<object>} The module namespace.
	 */
	async function plain(dir, name) {
		fresh += 1;
		return import(`${path.join(dir, name)}?plain=${fresh}`);
	}

	/**
	 * Rewrite one file of the `ns` folder and reload its path.
	 * @param {string} dir - The folder.
	 * @param {string} name - The file.
	 * @param {string} source - The new source.
	 * @param {string} reloadPath - The path to reload.
	 * @returns {Promise<void>}
	 */
	async function rewrite(dir, name, source, reloadPath) {
		writeFileSync(path.join(dir, name), source);
		await api.slothlet.api.reload(reloadPath);
	}

	/**
	 * The node at `ns.m`, materialized: reads and writes go through the api's own chain, and after a reload
	 * the node is loaded again before anything reads it.
	 * @returns {Promise<object>} The node.
	 */
	async function node() {
		await api.ns.m;
		return api.ns.m;
	}

	/**
	 * Rewrite the `m.mjs` file of the `ns` folder.
	 * @param {string} dir - The folder.
	 * @param {string} source - The new source.
	 * @returns {Promise<void>}
	 */
	async function write(dir, source) {
		writeFileSync(path.join(dir, "m.mjs"), source);
	}

	describe.each(RELOADS)("key order after a reload of %s", (_label, reload) => {
		it("a member that stays, a new one and a swap answer the fresh file's order", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n" });
			await node();
			await write(dir, "export const a = 9;\nexport const b = 8;\nexport const c = 7;\n");
			await reload(api);
			expect(Object.keys(await node())).toEqual(["a", "b", "c"]);
			await write(dir, "export const a = 1;\nexport const n = 2;\nexport const c = 3;\n");
			await reload(api);
			expect(Object.keys(await node())).toEqual(["a", "n", "c"]);
			await write(dir, "export const c = 1;\nexport const a = 2;\n");
			await reload(api);
			expect(Object.keys(await node())).toEqual(["c", "a"]);
		});

		it("a dropped member is gone, and one the file brings back is at the file's place", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n" });
			await node();
			await write(dir, "export const a = 1;\nexport const c = 3;\n");
			await reload(api);
			expect(Object.keys(await node())).toEqual(["a", "c"]);
			await write(dir, "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n");
			await reload(api);
			expect(Object.keys(await node())).toEqual(["a", "b", "c"]);
		});

		it("a write over a file member keeps the member's own place", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n" });
			(await node()).b = "W";
			expect(Object.keys(await node())).toEqual(["a", "b", "c"]);
			await write(dir, "export const a = 9;\nexport const b = 8;\nexport const c = 7;\n");
			await reload(api);
			expect((await node()).b).toBe("W");
			expect(Object.keys(await node())).toEqual(["a", "b", "c"]);
		});

		it("a write of a member the file does not have goes after the file's members, in the order written", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\n" });
			const written = await node();
			written.zz = 1;
			written.yy = 2;
			await write(dir, "export const a = 9;\n");
			await reload(api);
			const read = await node();
			expect(read.zz).toBe(1);
			expect(read.yy).toBe(2);
			expect(Object.keys(read)).toEqual(["a", "zz", "yy"]);
		});

		it("a write over a member the file then drops stays, after the file's members", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\nexport const b = 2;\n" });
			(await node()).b = "W";
			await write(dir, "export const a = 9;\n");
			await reload(api);
			const read = await node();
			expect(read.b).toBe("W");
			expect(Object.keys(read)).toEqual(["a", "b"]);
		});

		it("a member the host wrote that the file later gains stays after the file's members", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\n" });
			const written = await node();
			written.zz = 1;
			await write(dir, "export const zz = 2;\nexport const a = 9;\n");
			await reload(api);
			// The plain-JS twin answers the file's place (`["zz", "a"]`); every mode answers after the file's
			// members, so the row holds to that — the design's own left-as-it-is difference.
			const twin = await plain(dir, "m.mjs");
			const read = await node();
			expect(Object.keys(twin)).toEqual(["zz", "a"]);
			expect(read.zz).toBe(1);
			expect(Object.keys(read)).toEqual(["a", "zz"]);
		});

		it("two host writes over two reloads keep the order written", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\n" });
			const first = await node();
			first.k1 = 1;
			await write(dir, "export const a = 9;\n");
			await reload(api);
			(await node()).k2 = 2;
			await write(dir, "export const a = 8;\n");
			await reload(api);
			const read = await node();
			expect(read.k1).toBe(1);
			expect(read.k2).toBe(2);
			// The rule answers the order written in every mode, as plain JS does.
			expect(Object.keys(read)).toEqual(["a", "k1", "k2"]);
		});

		it("a member the host deleted stays gone while the file holds it, and comes back at the file's place when the file brings it back", async () => {
			const dir = await boot({ "m.mjs": "export const a = 1;\nexport const b = 2;\n" });
			delete (await node()).b;
			await write(dir, "export const a = 9;\nexport const b = 8;\n");
			await reload(api);
			// The file still holds b, so the deletion holds and the value stays the deleted one.
			expect(Object.hasOwn(await node(), "b")).toBe(false);
			await write(dir, "export const a = 9;\n");
			await reload(api);
			// The file drops b too, so the deletion is spent: b stays gone.
			expect(Object.hasOwn(await node(), "b")).toBe(false);
			await write(dir, "export const a = 10;\nexport const b = 2;\n");
			await reload(api);
			const read = await node();
			// A later version of the file that has b again brings it back, at the file's place. The file
			// changes a as well, so the read proves the reload served this version of the file.
			expect(read.a).toBe(10);
			expect(read.b).toBe(2);
			expect(Object.keys(read)).toEqual(["a", "b"]);
		});
	});

	/**
	 * The source of `export const x = …` for one kind, as a file's member.
	 * @param {string} kind - The kind name.
	 * @returns {string} The file source.
	 */
	const source = (kind) =>
		({
			value: "export const x = 5;\n",
			object: "export const x = { k: 1 };\n",
			fn: "export function x(a) {\n\treturn a;\n}\n",
			array: "export const x = [1, 2];\n",
			accessor: "const _v = 7;\nexport default { get x() {\n\treturn _v;\n} };\n",
			nullish: "export const x = null;\n"
		})[kind];

	/**
	 * What the node's `x` member answers for a kind, and what proves the kind: the accessor's descriptor,
	 * the function's call, the array's members, the bare value.
	 * @param {object} node - The reloaded node.
	 * @param {string} kind - The kind name.
	 * @returns {*} The member's answer.
	 */
	const member = (node, kind) => {
		if (kind === "accessor") {
			expect(typeof Object.getOwnPropertyDescriptor(node, "x")?.get).toBe("function");
			return node.x;
		}
		return node.x;
	};

	describe("the kind table", () => {
		it.each(["value", "object", "fn", "array", "accessor", "nullish"])("a member that stays a %s keeps its node", async (kind) => {
			const dir = await boot({ "m.mjs": source(kind) });
			const held = member(await node(), kind);
			await rewrite(dir, "m.mjs", source(kind), "ns.m");
			const after = member(await node(), kind);
			if (kind === "accessor") {
				expect(after).toBe(7);
			} else if (mode === "eager") {
				// The node is reused in place, so the member the caller held is the one that stands there now.
				expect(after).toBe(held);
			} else if (kind === "fn") {
				// Lazy rebuilds the value on load; a kept reference keeping its identity is #1905's, not this
				// rewrite's. What is owed here is the fresh value's answer: the member works as its kind again.
				expect(typeof after).toBe("function");
				expect(after(3)).toBe(3);
				expect(after.name).toBe(held.name);
			} else {
				// Lazy rebuilds the value on load; a kept reference keeping its identity is #1905's, not this
				// rewrite's. What is owed here is the fresh value's answer.
				expect(after).toEqual(held);
			}
		});

		it.each([
			["value", "object"],
			["value", "fn"],
			["value", "array"],
			["value", "accessor"],
			["value", "nullish"],
			["object", "value"],
			["object", "fn"],
			["object", "array"],
			["object", "accessor"],
			["object", "nullish"],
			["fn", "value"],
			["fn", "object"],
			["fn", "array"],
			["fn", "accessor"],
			["fn", "nullish"],
			["array", "value"],
			["array", "object"],
			["array", "fn"],
			["array", "accessor"],
			["array", "nullish"],
			["accessor", "value"],
			["accessor", "object"],
			["accessor", "fn"],
			["accessor", "array"],
			["accessor", "nullish"],
			["nullish", "value"],
			["nullish", "object"],
			["nullish", "fn"],
			["nullish", "array"],
			["nullish", "accessor"]
		])("a member that changes from %s to %s answers as a fresh load does", async (from, to) => {
			const dir = await boot({ "m.mjs": source(from) });
			const held = member(await node(), from);
			await rewrite(dir, "m.mjs", source(to), "ns.m");
			const twin = await plain(dir, "m.mjs");
			const read = member(await node(), to);
			if (to === "accessor") {
				expect(read).toBe(7);
			} else if (to === "fn") {
				expect(typeof read).toBe("function");
				expect(read(3)).toBe(3);
				expect(read.name).toBe(twin.x.name);
			} else if (to === "object") {
				expect(read).toEqual({ k: 1 });
			} else if (to === "array") {
				expect(read).toEqual([1, 2]);
			} else if (to === "nullish") {
				expect(read).toBeNull();
			} else {
				expect(read).toBe(twin.x);
			}
			// A kept reference answers what stands at its path from then on; only a same-kind reuse keeps
			// its identity, and a different kind places a fresh node. An accessor and a bare null have no
			// node, so there is nothing to hold.
			if (from === to) expect(held).toBe(read);
			else if (from !== "accessor" && from !== "nullish" && to !== "accessor" && to !== "nullish") {
				expect(held).not.toBe(read);
			}
		});
	});

	it("a frozen node inside a dropped member keeps its object", async () => {
		const dir = await boot({ "m.mjs": "export const o = { p: { q: { r: { v: 1 } }, fn() {\n\treturn 2;\n} } };\n" });
		const p = (await node()).o.p;
		Object.freeze(p);
		await rewrite(dir, "m.mjs", "export const other = 1;\n", "ns.m");
		expect(Object.keys(p)).toEqual(["q", "fn"]);
		expect(p.q.r.v).toBe(1);
		expect(p.fn()).toBe(2);
	});

	it.each([
		["frozen", (node) => Object.freeze(node)],
		["sealed", (node) => Object.seal(node)],
		["closed", (node) => Object.preventExtensions(node)]
	])("a %s member gets a fresh node with the fresh value, and the held one keeps its object", async (_kind, close) => {
		const dir = await boot({ "m.mjs": "export const o = { k: 1 };\n" });
		const held = (await node()).o;
		close(held);
		await rewrite(dir, "m.mjs", "export const o = { z: 2 };\n", "ns.m");
		const read = await node();
		expect(read.o).toEqual({ z: 2 });
		expect(read.o).not.toBe(held);
		expect(Object.keys(held)).toEqual(["k"]);
		expect(held.k).toBe(1);
	});

	it("a dropped symbol-keyed and a dropped non-enumerable member are gone", async () => {
		const dir = await boot({
			"m.mjs": 'export const x = { b: 1 };\nx[Symbol.for("q")] = 1;\nObject.defineProperty(x, "h", { value: 1, enumerable: false });\n'
		});
		expect(Reflect.ownKeys((await node()).x)).toHaveLength(3);
		await rewrite(dir, "m.mjs", "export const x = { b: 2 };\n", "ns.m");
		const read = await node();
		expect(Reflect.ownKeys(read.x)).toEqual(["b"]);
		expect(read.x.b).toBe(2);
	});

	it("a member dropped and restored: a reference held to it follows it", async () => {
		const dir = await boot({ "m.mjs": "export const o = { v: 1 };\n" });
		const held = (await node()).o;
		await rewrite(dir, "m.mjs", "export const other = 1;\n", "ns.m");
		expect(Object.hasOwn(await node(), "o")).toBe(false);
		await rewrite(dir, "m.mjs", "export const o = { v: 2 };\n", "ns.m");
		// The kept reference follows the member that came back: it answers what stands at its path now. Lazy
		// answers through the reference's own deferred read, so the answer is awaited in both modes.
		expect(await held.v).toBe(2);
	});

	it("a removed nested file answers a kept reference as removed, and one more reload of the path does not bring it back", async () => {
		const dir = await boot({ "m.mjs": "export const v = 1;\n" });
		mkdirSync(path.join(dir, "sub"), { recursive: true });
		writeFileSync(path.join(dir, "sub", "k.mjs"), "export const k = 1;\n");
		writeFileSync(path.join(dir, "sub", "m.mjs"), "export const v = 1;\n");
		await api.slothlet.api.reload("ns");
		const kept = await api.ns.sub.m;
		void kept.v;
		rmSync(path.join(dir, "sub", "m.mjs"));
		await api.slothlet.api.reload("ns.sub.m");
		// The kept reference answers as removed while nothing stands at its path.
		expect(Object.hasOwn(kept, "v")).toBe(false);
		// A second reload of the removed path does not bring the file back: it answers API_PATH_NOT_FOUND,
		// even with the file on disk again. The folders are awaited first, as a lazy tree needs.
		await api.ns;
		await api.ns.sub;
		writeFileSync(path.join(dir, "sub", "m.mjs"), "export const v = 1;\n");
		await expect(api.slothlet.api.reload("ns.sub.m")).rejects.toMatchObject({ code: "API_PATH_NOT_FOUND" });
		await api.slothlet.api.reload("ns");
		// The parent's reload brings the file back.
		await api.ns;
		await api.ns.sub;
		expect((await api.ns.sub.m).v).toBe(1);
	});

	it("a root file that is removed is gone after a reload of its path, and comes back with the root's", async () => {
		const rootDir = makeTestTmpDirSync("reload-eager-member-diff-root");
		try {
			writeFileSync(path.join(rootDir, "m.mjs"), "export const v = 1;\n");
			writeFileSync(path.join(rootDir, "k.mjs"), "export const v = 9;\n");
			api = await slothlet({ base: rootDir, mode, runtime, silent: true });
			await api.m;
			void api.m.v;
			rmSync(path.join(rootDir, "m.mjs"));
			await api.slothlet.api.reload("m");
			expect(Object.hasOwn(api, "m")).toBe(false);
			writeFileSync(path.join(rootDir, "m.mjs"), "export const v = 1;\n");
			await api.slothlet.api.reload(".");
			expect((await api.m).v).toBe(1);
		} finally {
			rmSync(rootDir, { recursive: true, force: true });
		}
	});

	it("a frozen root node gets a fresh node with the fresh value", async () => {
		const rootDir = makeTestTmpDirSync("reload-eager-member-diff-root-frozen");
		try {
			writeFileSync(path.join(rootDir, "m.mjs"), "export const v = 1;\n");
			api = await slothlet({ base: rootDir, mode, runtime, silent: true, api: { mutations: { freeze: true } } });
			const held = await api.m;
			Object.freeze(held);
			writeFileSync(path.join(rootDir, "m.mjs"), "export const v = 2;\n");
			await api.slothlet.api.reload("m");
			const node = await api.m;
			expect(node.v).toBe(2);
			expect(node).not.toBe(held);
			expect(held.v).toBe(1);
			expect(Object.isFrozen(held)).toBe(true);
		} finally {
			rmSync(rootDir, { recursive: true, force: true });
		}
	});

	it("a callable folder's siblings follow the fresh files", async () => {
		const dir = await boot({
			"cf/cf.mjs": "export default function cf() {\n\treturn 1;\n}\n",
			"cf/side.mjs": "export const side = 1;\n"
		});
		await api.ns.cf;
		expect(api.ns.cf.side).toBe(1);
		await rewrite(dir, "cf/side.mjs", "export const side = 2;\n", "ns.cf");
		await api.ns.cf;
		expect(api.ns.cf.side).toBe(2);
		rmSync(path.join(dir, "cf", "side.mjs"));
		await api.slothlet.api.reload("ns.cf");
		await api.ns.cf;
		expect(Object.hasOwn(api.ns.cf, "side")).toBe(false);
		writeFileSync(path.join(dir, "cf", "more.mjs"), "export const more = 3;\n");
		await api.slothlet.api.reload("ns.cf");
		await api.ns.cf;
		expect(api.ns.cf.more).toBe(3);
		expect(typeof api.ns.cf).toBe("function");
		expect(api.ns.cf()).toBe(1);
	});

	it.each(["merge", "merge-replace"])(
		"a member one module of a shared mount drops is gone, and the other module's stand (%s)",
		async (collision) => {
			root = makeTestTmpDirSync("reload-eager-member-diff-shared");
			const base = path.join(root, "base");
			mkdirSync(base, { recursive: true });
			const aDir = path.join(root, "a");
			const bDir = path.join(root, "b");
			mkdirSync(path.join(aDir, "sub"), { recursive: true });
			mkdirSync(bDir, { recursive: true });
			writeFileSync(path.join(aDir, "a.mjs"), "export const o = { v: 1 };\n");
			writeFileSync(path.join(aDir, "sub", "z.mjs"), "export const z = () => 1;\n");
			writeFileSync(path.join(bDir, "b.mjs"), 'export const bf = () => "bf";\nexport const bo = { v: "bo" };\n');
			api = await slothlet({
				base,
				mode,
				runtime,
				silent: true,
				api: { mutations: { add: true, reload: true }, collision: { mode: { api: collision } } }
			});
			await api.slothlet.api.add("mnt", aDir, { id: "a" });
			await api.slothlet.api.add("mnt", bDir, { id: "b" });
			await api.mnt;
			// A folder add mounts each file's exports under the file's own name: `mnt.a.o`, `mnt.b.bf`.
			const heldO = await api.mnt.a.o;
			const heldBf = await api.mnt.b.bf;
			expect(await heldBf()).toBe("bf");
			// A's file drops o, and its sub/z file is removed.
			writeFileSync(path.join(aDir, "a.mjs"), "export const other = 1;\n");
			rmSync(path.join(aDir, "sub", "z.mjs"));
			await api.slothlet.api.reload("a");
			expect(Object.hasOwn(await api.mnt.a, "o")).toBe(false);
			// A reference held to what A dropped answers as removed; the other module's stand.
			expect(Object.hasOwn(heldO, "v")).toBe(false);
			expect(Object.hasOwn((await api.mnt.sub) ?? {}, "z")).toBe(false);
			expect(await api.mnt.b.bf()).toBe("bf");
			expect(await api.mnt.b.bf).toBe(heldBf);
			expect((await api.mnt.b.bo).v).toBe("bo");
			expect(await api.mnt.a.other).toBe(1);
		}
	);

	it("a non-configurable member is redefined by the fresh value without a throw", async () => {
		const dir = await boot({
			"m.mjs": 'export const o = {};\nObject.defineProperty(o, "nc", { value: 1, configurable: false });\n'
		});
		await node();
		await rewrite(dir, "m.mjs", 'export const o = {};\nObject.defineProperty(o, "nc", { value: 2, configurable: false });\n', "ns.m");
		expect((await node()).o.nc).toBe(2);
	});

	it("a member code made non-configurable at runtime is redefined by the fresh value without a throw (#1936)", async () => {
		// #1936's shape: an accessor the api fronts, a runtime defineProperty that makes it non-configurable, then a
		// reload — the reload completes and the member answers what the reloaded file exports.
		const dir = await boot({ "m.mjs": "const _v = 7;\nexport default { get ax() {\n\treturn _v;\n} };\n" });
		const held = await node();
		expect(held.ax).toBe(7);
		Object.defineProperty(held, "ax", { configurable: false });
		await rewrite(dir, "m.mjs", "const _v = 8;\nexport default { get ax() {\n\treturn _v;\n} };\n", "ns.m");
		expect((await node()).ax).toBe(8);
	});

	it.each([
		["null to a number", "export default null;\n"],
		["a Map to a number", "export default new Map();\n"]
	])("a root file that goes from %s to a number answers the fresh value", async (_label, before) => {
		const rootDir = makeTestTmpDirSync("reload-eager-member-diff-root-nullish");
		try {
			writeFileSync(path.join(rootDir, "m.mjs"), before);
			api = await slothlet({ base: rootDir, mode, runtime, silent: true });
			await api.m;
			writeFileSync(path.join(rootDir, "m.mjs"), "export default 5;\n");
			await api.slothlet.api.reload("m");
			expect(await api.m).toBe(5);
		} finally {
			rmSync(rootDir, { recursive: true, force: true });
		}
	});

	it("a run open across the reload reads its own snapshot, and the api reads the new tree", async () => {
		const dir = await boot({ "m.mjs": "export const v = 1;\n" });
		await api.ns.m;
		const seen = [];
		let openTheGate;
		const gate = new Promise((resolve) => {
			openTheGate = resolve;
		});
		const run = api.slothlet.context.run({}, async () => {
			await gate;
			// The read is made inside the run, after the reload: the run reads its own snapshot.
			seen.push((await api.ns.m).v);
		});
		// The reload runs outside the run while it sits at the gate.
		await write(dir, "export const v = 2;\n");
		await api.slothlet.api.reload("ns.m");
		openTheGate();
		await run;
		seen.push((await node()).v);
		expect(seen).toEqual([1, 2]);
	});

	it("a provided name member and a built-in name follow their own rules", async () => {
		const dir = await boot({ "f.mjs": 'export class f {\n\tstatic name = "FILE";\n}\n' });
		let f = await api.ns.f;
		// A class static is a member the file provides: a host deletion stays gone, by path, by parent and in full.
		delete f.name;
		for (const [, reload] of [["the path", (a) => a.slothlet.api.reload("ns.f")], ...RELOADS.slice(1)]) {
			await reload(api);
			await api.ns;
			f = await api.ns.f;
			expect(Object.hasOwn(f, "name")).toBe(false);
		}
		// The built-in comes back with the fresh function, and stays hidden.
		await rewrite(dir, "f.mjs", "export function f(a, b) {\n\treturn 1;\n}\n", "ns.f");
		const node = await api.ns.f;
		expect(node.name).toBe("f");
		expect(Object.getOwnPropertyDescriptor(node, "name").enumerable).toBe(false);
		expect(node.length).toBe(2);
	});

	it.runIf(mode === "eager")("a host write to a provided name member is kept by a reload", async () => {
		// Lazy loses a lone host write to a class's own static name (#2003), so this row is eager-only.
		const dir = await boot({ "f.mjs": 'export class f {\n\tstatic name = "FILE";\n}\n' });
		(await api.ns.f).name = "HOST";
		await rewrite(dir, "f.mjs", 'export class f {\n\tstatic name = "FILE";\n}\n', "ns.f");
		expect((await api.ns.f).name).toBe("HOST");
	});

	it.each([
		["the root's path", (a) => a.slothlet.api.reload("config")],
		["the root's api", (a) => a.slothlet.api.reload()]
	])("a root file's accessor made non-configurable at runtime is redefined by a reload of %s (#1936)", async (_label, reload) => {
		const rootDir = makeTestTmpDirSync("reload-eager-member-diff-root-accessor");
		try {
			writeFileSync(path.join(rootDir, "config.mjs"), "const _v = 7;\nexport default { get ax() {\n\treturn _v;\n} };\n");
			api = await slothlet({ base: rootDir, mode, runtime, silent: true });
			const held = await api.config;
			expect(held.ax).toBe(7);
			Object.defineProperty(held, "ax", { configurable: false });
			writeFileSync(path.join(rootDir, "config.mjs"), "const _v = 8;\nexport default { get ax() {\n\treturn _v;\n} };\n");
			await reload(api);
			expect((await api.config).ax).toBe(8);
		} finally {
			rmSync(rootDir, { recursive: true, force: true });
		}
	});

	it("a deletion recorded while the leaf was an object does not take the replacing function's built-in name", async () => {
		const dir = await boot({ "m.mjs": 'export const x = { name: "N" };\n' });
		delete (await node()).x.name;
		await rewrite(dir, "m.mjs", "export function x() {\n\treturn 1;\n}\n", "ns.m");
		const read = await node();
		expect(typeof read.x).toBe("function");
		expect(read.x.name).toBe("x");
	});

	it("a name export that becomes a function answers the function's own name", async () => {
		const dir = await boot({ "m.mjs": 'export const name = "N";\n' });
		await api.ns.m;
		await rewrite(dir, "m.mjs", "export function name() {\n\treturn 1;\n}\n", "ns.m");
		const node = await api.ns.m;
		expect(typeof node.name).toBe("function");
		expect(node.name.name).toBe("name");
		expect(await node.name()).toBe(1);
	});
});

describe.each(CONFIGS)("a reload by path or id keeps what it has no reason to drop ($mode, $runtime)", ({ mode, runtime }) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Write files under a fresh folder.
	 * @param {Record<string, string>} files - Path under the folder to source.
	 * @returns {string} The folder.
	 */
	function put(files) {
		root ??= makeTestTmpDirSync("reload-eager-member-diff-mount");
		for (const [name, source] of Object.entries(files)) {
			mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
			writeFileSync(path.join(root, name), source);
		}
		return root;
	}

	/**
	 * Load the folder's `base`, with per-add collision modes on.
	 * @returns {Promise<object>} The api.
	 */
	async function boot() {
		put({ "base/zz.mjs": "export const z = 1;\n" });
		api = await slothlet({
			base: path.join(root, "base"),
			mode,
			runtime,
			silent: true,
			api: { collision: { mode: "merge", override: true } }
		});
		return api;
	}

	it.each([
		["an array", [1, 2]],
		["a Map", new Map([[1, 1]])]
	])("%s a module wrote over an added root member is left as written by a reload of the base", async (_label, value) => {
		const fixture = path.resolve("api_tests/api_test_root_placement");
		api = await slothlet({ base: path.join(fixture, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("box", path.join(fixture, "m1", "box.mjs"), { id: "m1" });
		expect(api.act.change("assign", "box", value)).toBe("done");
		await api.slothlet.api.reload(".");
		expect(Array.isArray(value) ? [...api.box] : api.box.get(1)).toEqual(Array.isArray(value) ? value : 1);
	});

	it("a self-named default of null beside another file is still the mount's default after a reload", async () => {
		const dir = put({ "B/t.mjs": "export default null;\n", "B/other.mjs": "export const w = 1;\n" });
		await boot();
		await api.slothlet.api.add("t", path.join(dir, "B"), { id: "B" });
		await api.slothlet.api.reload("t");
		await api.t;
		expect([api.t.default, await api.t.other.w]).toEqual([null, 1]);
	});

	it.each([
		["the path", "t"],
		["the module id", "B"]
	])("members written onto a hoisted mount answer after two reloads of %s", async (_label, target) => {
		const dir = put({
			"B/t/t.mjs": "function t() {\n\treturn 1;\n}\nt.st = 1;\nexport default t;\n",
			"B/other.mjs": "export const w = 1;\n"
		});
		await boot();
		await api.slothlet.api.add("t", path.join(dir, "B"), { id: "B" });
		await api.t;
		api.t.wfn = () => "wf";
		api.t.wobj = { q: 1 };
		for (let count = 0; count < 2; count++) {
			await api.slothlet.api.reload(target);
			await api.t;
			expect([await api.t.wfn(), await api.t.wobj.q]).toEqual(["wf", 1]);
		}
	});

	it("members written onto a mount two modules share by merge-replace answer after two reloads of its path", async () => {
		const dir = put({
			"B/t.mjs": "export default { b: 1 };\n",
			"C/t.mjs": "export default function t() {\n\treturn 2;\n}\n"
		});
		await boot();
		await api.slothlet.api.add("t", path.join(dir, "B", "t.mjs"), { id: "B" });
		await api.slothlet.api.add("t", path.join(dir, "C", "t.mjs"), { id: "C", collision: { mode: "merge-replace" } });
		await api.t;
		api.t.wfn = () => "wf";
		api.t.wobj = { q: 1 };
		for (let count = 0; count < 2; count++) {
			await api.slothlet.api.reload("t");
			await api.t;
			expect([await api.t.wfn(), await api.t.wobj.q]).toEqual(["wf", 1]);
		}
	});

	it("members deleted from a mount two modules share by merge-replace stay deleted through two reloads of its path", async () => {
		const dir = put({
			"B/t.mjs": "export default { b: 1 };\n",
			"C/t.mjs": "export default function t() {\n\treturn 2;\n}\n"
		});
		await boot();
		await api.slothlet.api.add("t", path.join(dir, "B", "t.mjs"), { id: "B" });
		await api.slothlet.api.add("t", path.join(dir, "C", "t.mjs"), { id: "C", collision: { mode: "merge-replace" } });
		await api.t;
		delete api.t.b;
		for (let count = 0; count < 2; count++) {
			await api.slothlet.api.reload("t");
			await api.t;
			expect([api.t.b, await api.t()]).toEqual([undefined, 2]);
		}
	});

	it.each([
		["the shared path", "h.box"],
		["the added module's id", "B"],
		["the base", "."]
	])(
		"a Map, a null, an accessor, a value and an object deleted from a shared mount stay deleted through reloads of %s",
		async (_label, target) => {
			const dir = put({
				"base/h/box.mjs": 'export default { m: new Map([[1, 1]]), n: null, v: 1, o: { y: 1 }, get g() { return "g"; } };\n',
				"B/box.mjs": "export default { b: 2 };\n"
			});
			await boot();
			await api.slothlet.api.add("h", path.join(dir, "B"), { id: "B" });
			await api.h.box;
			for (const key of ["m", "n", "v", "o", "g"]) delete api.h.box[key];
			for (let count = 0; count < 3; count++) {
				await api.slothlet.api.reload(target);
				await api.h.box;
				expect(Object.keys(api.h.box)).toEqual(["b"]);
			}
		}
	);

	/**
	 * A default export with a hidden member, a hidden accessor and a symbol-keyed one, each named by `prefix`.
	 * @param {string} prefix - The names' prefix.
	 * @returns {string} The source.
	 */
	const hidden = (prefix) =>
		`const o = { ${prefix}: 1 };\n` +
		`Object.defineProperty(o, "${prefix}hid", { value: "h", enumerable: false, configurable: true });\n` +
		`Object.defineProperty(o, "${prefix}map", { value: new Map([[1, "m"]]), enumerable: false, configurable: true });\n` +
		`Object.defineProperty(o, "${prefix}acc", { get: () => "g", enumerable: false, configurable: true });\n` +
		`o[Symbol.for("${prefix}")] = "s";\nexport default o;\n`;

	it.each([
		["the base", (a) => a.slothlet.api.reload(".")],
		["the added module's id", (a) => a.slothlet.api.reload("B")],
		["the shared path", (a) => a.slothlet.api.reload("h")]
	])("hidden and symbol-keyed members of a node two modules share stay through a reload of %s", async (_label, reload) => {
		const dir = put({ "base/h/box.mjs": hidden("a"), "B/box.mjs": hidden("b") });
		await boot();
		await api.slothlet.api.add("h", path.join(dir, "B"), { id: "B" });
		await api.h.box;
		const read = () =>
			["a", "b"].map((p) => [
				api.h.box[`${p}hid`],
				api.h.box[`${p}map`]?.get(1),
				api.h.box[`${p}acc`],
				api.h.box[Symbol.for(p)],
				Object.getOwnPropertyDescriptor(api.h.box, `${p}hid`)?.enumerable
			]);
		const before = read();
		for (let count = 0; count < 2; count++) {
			await reload(api);
			await api.h.box;
			expect(read()).toEqual(before);
		}
	});

	const held = (n) =>
		`export const num = ${n};\nexport const map = new Map([[1, ${n}]]);\nexport const date = new Date(${n});\nexport const nul = null;\nexport const und = undefined;\n`;

	it("a Map, a Date, a null and an undefined member a root file no longer has are gone after a reload of its path", async () => {
		put({ "base/m.mjs": `export const keep = 1;\n${held(1)}` });
		await boot();
		await api.m;
		put({ "base/m.mjs": "export const keep = 1;\n" });
		await api.slothlet.api.reload("m");
		await api.m;
		expect(Object.keys(api.m)).toEqual(["keep"]);
	});

	it("a changed Map and Date member of a root file answer the file's new value after a reload of its path", async () => {
		put({ "base/m.mjs": held(1) });
		await boot();
		await api.m;
		put({ "base/m.mjs": held(2) });
		await api.slothlet.api.reload("m");
		await api.m;
		expect([api.m.map.get(1), api.m.date.getTime()]).toEqual([2, 2]);
	});

	it("a Map written over a root file's member at runtime stays through a reload of its path", async () => {
		put({ "base/m.mjs": held(1) });
		await boot();
		await api.m;
		api.m.map = new Map([[1, "w"]]);
		put({ "base/m.mjs": held(2) });
		await api.slothlet.api.reload("m");
		await api.m;
		expect(api.m.map.get(1)).toBe("w");
	});
});

describe.each(CONFIGS)(
	"a root file whose export changes kind keeps its place among the root keys ($mode, $runtime)",
	({ mode, runtime }) => {
		const open = [];
		let root = null;

		afterEach(async () => {
			for (const instance of open.splice(0)) await instance.slothlet.shutdown();
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		const KINDS = {
			object: "export default { x: 1 };\n",
			function: "export function b() {\n\treturn 2;\n}\n",
			primitive: "export default 2;\n",
			instance: "class K {\n\tx = 3;\n}\nexport default new K();\n",
			array: "export default [1, 2];\n"
		};
		const CHANGES = Object.keys(KINDS).flatMap((from) =>
			Object.keys(KINDS)
				.filter((to) => to !== from)
				.map((to) => [from, to])
		);

		describe.each([
			["the file's path", (api) => api.slothlet.api.reload("b"), true],
			["the base", (api) => api.slothlet.api.reload("."), true],
			["everything", (api) => api.slothlet.reload(), false]
		])("after a reload of %s", (_label, reload, keepsWrites) => {
			it.each(CHANGES)("%s to %s", async (from, to) => {
				root = makeTestTmpDirSync("reload-eager-member-diff-order");
				const beside = "export const v = 1;\nexport const gone = 2;\n";
				const write = (name, source) => writeFileSync(path.join(root, name), source);
				write("a.mjs", beside);
				write("b.mjs", KINDS[from]);
				write("c.mjs", beside);
				const load = async () => {
					const instance = await slothlet({ base: root, mode, runtime, silent: true });
					open.push(instance);
					return instance;
				};
				const shape = async (api) => {
					const value = await api.b;
					return [Object.keys(api), typeof value, Array.isArray(value), typeof value === "object" ? Object.keys(value) : []];
				};
				const api = await load();
				await api.a.v;
				await api.c.v;
				api.a.written = 5;
				delete api.c.gone;
				write("b.mjs", KINDS[to]);
				await reload(api);
				expect(await shape(api)).toEqual(await shape(await load()));
				if (keepsWrites) expect(api.a.written).toBe(5);
			});
		});
	}
);

describe.each(["eager", "lazy"])("a reload puts the rebuilt value where the old one stood (%s)", (mode) => {
	const open = [];
	let root = null;

	afterEach(async () => {
		for (const instance of open.splice(0)) await instance.slothlet.shutdown();
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	const KINDS = {
		object: "export default { x: 1 };\n",
		instance: "class K {\n\tx = 3;\n}\nexport default new K();\n",
		array: "export default [1, 2];\n"
	};
	const CHANGES = [
		["object", "instance"],
		["instance", "array"],
		["array", "object"]
	];
	const ATTRIBUTES = {
		"no attribute": null,
		"enumerable off": { enumerable: false },
		"writable off": { writable: false },
		"configurable off": { configurable: false },
		"writable and configurable off": { writable: false, configurable: false }
	};
	// Where `b` stands: a root file, or the first of two modules added, at the root or one level down.
	const PLACES = {
		"a root file": { at: null, holder: (api) => api, sibling: (api) => api.c, target: "b" },
		"a mount": { at: "", holder: (api) => api, sibling: (api) => api.last, target: "b" },
		"a mount one level down": { at: "x.", holder: (api) => api.x, sibling: (api) => api.x.last, target: "x.b" }
	};
	const RELOADS_OF = {
		"its path": (api, target) => api.slothlet.api.reload(target),
		"the base": (api) => api.slothlet.api.reload("."),
		everything: (api) => api.slothlet.reload()
	};
	const CELLS = [
		["a root file", "its path", Object.keys(ATTRIBUTES)],
		["a root file", "the base", Object.keys(ATTRIBUTES)],
		["a mount", "its path", ["no attribute", "enumerable off", "writable and configurable off"]],
		["a mount", "everything", ["no attribute", "enumerable off"]],
		["a mount one level down", "its path", ["no attribute", "enumerable off", "writable and configurable off"]],
		["a mount one level down", "everything", ["no attribute"]]
	].flatMap(([place, reload, names]) => names.map((name) => [place, reload, name]));
	const beside = "export const v = 1;\nexport const gone = 2;\n";

	/**
	 * Write a file under the run's folder.
	 * @param {string} name - Path under the folder.
	 * @param {string} source - Its source.
	 * @returns {void}
	 */
	function write(name, source) {
		mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
		writeFileSync(path.join(root, name), source);
	}

	/**
	 * Load the folder's files, `b` at the place asked for.
	 * @param {?string} at - Null for a root file, otherwise what the added modules' paths start with.
	 * @returns {Promise<object>} The api.
	 */
	async function load(at) {
		const api = await slothlet({
			base: path.join(root, "base"),
			mode,
			runtime: "async",
			silent: true,
			api: { mutations: { freeze: true } }
		});
		open.push(api);
		if (at !== null) {
			await api.slothlet.api.add(`${at}b`, path.join(root, "B"), { id: "B" });
			await api.slothlet.api.add(`${at}last`, path.join(root, "C"), { id: "C" });
		}
		return api;
	}

	/**
	 * What a member answers, in a form two instances compare by.
	 * @param {object} holder - What holds `b`.
	 * @returns {Promise<Array<*>>} The holder's member names, and the value's shape.
	 */
	async function shape(holder) {
		const value = await holder.b;
		const keys = Object.keys(value);
		return [
			Object.getOwnPropertyNames(holder).filter((key) => ["a", "b", "c", "last"].includes(key)),
			typeof value,
			keys,
			keys.map((key) => value[key])
		];
	}

	const attributesOf = (holder) => {
		const { enumerable, writable, configurable } = Object.getOwnPropertyDescriptor(holder, "b");
		return { enumerable, writable, configurable };
	};

	describe.each(CELLS)("%s after a reload of %s, with %s", (place, label, name) => {
		it.each(CHANGES)("%s to %s", async (from, to) => {
			const { at, holder, sibling, target } = PLACES[place];
			root = makeTestTmpDirSync("reload-eager-member-diff-place");
			const changed = at === null ? "base/b.mjs" : "B/b.mjs";
			write("base/a.mjs", beside);
			write(at === null ? "base/c.mjs" : "C/last.mjs", beside);
			write(changed, KINDS[from]);
			const api = await load(at);
			await api.a.v;
			await sibling(api).v;
			await holder(api).b;
			if (ATTRIBUTES[name]) Reflect.defineProperty(holder(api), "b", ATTRIBUTES[name]);
			const set = attributesOf(holder(api));
			api.a.written = 5;
			delete sibling(api).gone;
			write(changed, KINDS[to]);
			await RELOADS_OF[label](api, target);
			const found = await shape(holder(api));
			const after = attributesOf(holder(api));
			// A reload of the base reads no added module's file again.
			if (at !== null && label === "the base") write(changed, KINDS[from]);
			expect(found).toEqual(await shape(holder(await load(at))));
			expect(after).toEqual(set);
			if (label !== "everything") {
				expect(api.a.written).toBe(5);
				expect(Object.keys(sibling(api))).not.toContain("gone");
			}
		});
	});
});
