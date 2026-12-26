/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-eager-member-set.test.vitest.mjs
 *	@Date: 2026-12-21T07:27:10-08:00 (1797866830)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:07:18-08:00 (1797937638)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload brings the fresh value's own members, and keeps what code changed at runtime (#1427, #1132).
 *
 * @description
 * Each row writes its fixture at run time, loads it, makes the change, rewrites the files and reloads (the path, the
 * parent and everything), then reads the api as a freshly imported file reads: a member the file no longer exports is
 * gone, one it gained is there, and restoring the file restores the set; a function's built-in `name` and `length` are
 * the fresh function's, whatever was deleted or defined over them; an exported `name` member of a namespace and a
 * static of a function that code deleted stay deleted while the file still has them; a file the folder no longer holds answers a reference held to it
 * as `api.remove` leaves it. Eager and lazy, async and live.
 * @module tests/vitests/suites/lifecycle/reload-eager-member-set
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const RELOADS = [
	["the path", (api, file) => api.slothlet.api.reload(`ns.${file}`)],
	["the parent", (api) => api.slothlet.api.reload("ns")],
	["everything", (api) => api.slothlet.reload()]
];

describe.each(CONFIGS)("a reload of eager and lazy nodes answers the fresh value's members ($mode, $runtime)", ({ mode, runtime }) => {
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
		root = makeTestTmpDirSync("reload-eager-member-set");
		const dir = path.join(root, "ns");
		mkdirSync(dir, { recursive: true });
		for (const [name, source] of Object.entries(files)) writeFileSync(path.join(dir, name), source);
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

	describe.each(RELOADS)("reload of %s", (_label, reload) => {
		it("a member the file no longer exports is gone, one it gained is there, and restoring the file restores the set", async () => {
			const first = "export const a = 1;\nexport const b = 2;\nexport const o = { k: 1 };\nexport function f() {\n\treturn 1;\n}\n";
			const second = "export const a = 5;\nexport const c = 3;\nexport const o = { z: 1 };\nexport function g() {\n\treturn 2;\n}\n";
			const dir = await boot({ "m.mjs": first });
			const kept = await api.ns.m;
			for (const source of [second, first]) {
				writeFileSync(path.join(dir, "m.mjs"), source);
				await reload(api, "m");
				const twin = await plain(dir, "m.mjs");
				const node = await api.ns.m;
				expect(Object.keys(node).sort()).toEqual(Object.keys(twin).sort());
				expect(node.a).toBe(twin.a);
				expect(node.b).toBe(twin.b);
				expect(node.c).toBe(twin.c);
				expect(node.o).toEqual(twin.o);
				expect(typeof node.f).toBe(typeof twin.f);
				expect(typeof node.g).toBe(typeof twin.g);
				if (_label !== "everything") expect(Object.keys(kept).sort()).toEqual(Object.keys(twin).sort());
			}
		});

		it("a function's built-in name and length deleted at runtime are the fresh function's after the reload", async () => {
			const dir = await boot({ "f.mjs": "export function f(a, b) {\n\treturn 1;\n}\n" });
			await api.ns.f;
			delete api.ns.f.name;
			delete api.ns.f.length;
			await reload(api, "f");
			const twin = (await plain(dir, "f.mjs")).f;
			const node = await api.ns.f;
			expect(Reflect.ownKeys(node).filter((k) => k === "name" || k === "length")).toEqual(
				Reflect.ownKeys(twin).filter((k) => k === "name" || k === "length")
			);
			expect(node.name).toBe(twin.name);
			expect(node.length).toBe(twin.length);
		});

		it("a function's built-in name and length set to another value are the fresh function's after the reload", async () => {
			const dir = await boot({ "f.mjs": "export function f(a, b) {\n\treturn 1;\n}\n" });
			await api.ns.f;
			Object.defineProperty(api.ns.f, "name", { value: "zz", configurable: true });
			Object.defineProperty(api.ns.f, "length", { value: 9, configurable: true });
			await reload(api, "f");
			const twin = (await plain(dir, "f.mjs")).f;
			const node = await api.ns.f;
			expect(node.name).toBe(twin.name);
			expect(node.length).toBe(twin.length);
		});

		it("an exported name member of a namespace that code deleted stays deleted while the file still has it", async () => {
			const dir = await boot({ "m.mjs": 'export const name = "N";\nexport const length = 3;\nexport const other = 1;\n' });
			await api.ns.m;
			delete api.ns.m.name;
			delete api.ns.m.length;
			const twin = { ...(await plain(dir, "m.mjs")) };
			delete twin.name;
			delete twin.length;
			await reload(api, "m");
			const node = await api.ns.m;
			expect(Object.keys(node).sort()).toEqual(Object.keys(twin).sort());
			expect(Object.hasOwn(node, "name")).toBe(false);
			expect(Object.hasOwn(node, "length")).toBe(false);
		});

		it("a static of a function that code deleted stays deleted while the file still has it", async () => {
			await boot({ "f.mjs": "export function f() {\n\treturn 1;\n}\nf.x = 5;\n" });
			await api.ns.f;
			expect(api.ns.f.x).toBe(5);
			delete api.ns.f.x;
			await reload(api, "f");
			const node = await api.ns.f;
			expect(Object.hasOwn(node, "x")).toBe(false);
			expect(node.x).toBeUndefined();
		});
	});

	describe.each([
		["the path", (a) => a.slothlet.api.reload("ns.m")],
		["the parent", (a) => a.slothlet.api.reload("ns")]
	])("a file the folder no longer holds, reload of %s", (_label, reload) => {
		it("answers a reference held to it as api.remove leaves it", async () => {
			/**
			 * What a reference held to the file's node answers.
			 * @param {object} node - The kept node.
			 * @returns {string} The answer.
			 */
			const answer = (node) => {
				try {
					return JSON.stringify([Object.keys(node), node.v, typeof node.f]);
				} catch (error) {
					return `throw:${error?.constructor?.name}`;
				}
			};
			const files = { "m.mjs": "export const v = 1;\nexport function f() {\n\treturn 2;\n}\n", "k.mjs": "export const v = 9;\n" };
			await boot(files);
			const kept = await api.ns.m;
			void kept.v;
			await api.slothlet.api.remove("ns.m");
			const removed = answer(kept);
			await api.slothlet.shutdown();
			rmSync(root, { recursive: true, force: true });
			const dir = await boot(files);
			const keptAgain = await api.ns.m;
			void keptAgain.v;
			rmSync(path.join(dir, "m.mjs"));
			await reload(api, "m");
			expect(answer(keptAgain)).toBe(removed);
		});
	});

	describe("a mount whose self-named file is hoisted onto it", () => {
		/**
		 * Load the instance on a fresh root that holds one file, so every mount below is an addition.
		 * @returns {Promise<void>} Nothing.
		 */
		async function start() {
			root = makeTestTmpDirSync("reload-eager-member-set");
			mkdirSync(path.join(root, "base"), { recursive: true });
			writeFileSync(path.join(root, "base", "b.mjs"), "export const b = 1;\n");
			api = await slothlet({ base: root, mode, runtime, silent: true });
		}

		/**
		 * Write a mount folder at the instance's base, add it and return the added module's id.
		 * @param {string} name - The mount path.
		 * @param {Record<string, string>} files - File name under the mount to source.
		 * @returns {Promise<string>} The added module's id.
		 */
		async function mount(name, files) {
			const dir = path.join(root, name);
			mkdirSync(dir, { recursive: true });
			for (const [fileName, source] of Object.entries(files)) writeFileSync(path.join(dir, fileName), source);
			return api.slothlet.api.add(name, dir);
		}

		it("the self-named function still answers after a reload by path and by id", async () => {
			await start();
			const id = await mount("thing", { "thing.mjs": "export function thing(x) {\n\treturn `base:${x}`;\n}\n" });
			expect(await api.thing("x")).toBe("base:x");
			await api.slothlet.api.reload("thing");
			expect(await api.thing("x")).toBe("base:x");
			await api.slothlet.api.reload(id);
			expect(await api.thing("x")).toBe("base:x");
			expect(api.thing.thing).toBeUndefined();
		});

		it("the self-named array, Map and instance keep their members after a reload by path and by id", async () => {
			await start();
			const listId = await mount("list", { "list.mjs": "export default [1, 2];\n" });
			const boxId = await mount("box", { "box.mjs": 'export default new Map([[1, "a"]]);\n' });
			const keeperId = await mount("keeper", {
				"keeper.mjs": 'export default new (class Keeper {\n\twho() {\n\t\treturn "k";\n\t}\n})();\n'
			});
			const reads = () => [api.list[0], api.list.length, api.box.get(1), api.keeper.who()];
			expect(reads()).toEqual([1, 2, "a", "k"]);
			await api.slothlet.api.reload("list");
			await api.slothlet.api.reload("box");
			await api.slothlet.api.reload("keeper");
			expect(reads()).toEqual([1, 2, "a", "k"]);
			await api.slothlet.api.reload(listId);
			await api.slothlet.api.reload(boxId);
			await api.slothlet.api.reload(keeperId);
			expect(reads()).toEqual([1, 2, "a", "k"]);
		});

		it("a self-named array whose file changes answers the fresh array after a reload", async () => {
			await start();
			const id = await mount("list", { "list.mjs": "export default [1, 2];\n" });
			writeFileSync(path.join(root, "list", "list.mjs"), "export default [3, 4];\n");
			await api.slothlet.api.reload("list");
			expect([...api.list]).toEqual([3, 4]);
			await api.slothlet.api.reload(id);
			expect([...api.list]).toEqual([3, 4]);
		});

		it("a callable folder inside a hoisted mount keeps the file beside the callable after a reload", async () => {
			await start();
			await mount("mnt", {
				"mnt.mjs": "export const a = 1;\n",
				"cf/cf.mjs": "export default function cf() {\n\treturn 1;\n}\n",
				"cf/side.mjs": "export const side = 1;\n"
			});
			await api.mnt;
			await api.mnt.cf;
			expect(api.mnt.cf.side).toBe(1);
			await api.slothlet.api.reload("mnt");
			expect(api.mnt.cf.side).toBe(1);
		});
	});
});
