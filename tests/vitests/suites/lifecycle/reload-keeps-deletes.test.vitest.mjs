/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-deletes.test.vitest.mjs
 *	@Date: 2026-12-01T08:50:15-08:00 (1796143815)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:41-08:00 (1798581101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A reload keeps a deletion and a change to an array made at runtime, as it keeps an assignment (#1132).
 *
 * @description
 * Fixture (written at run time): `data.mjs` exporting `list = [1, 2]`, `cfg = { nested: { a: 1 } }` and `gone = 1`;
 * `other.mjs` and `drop.mjs`, each exporting one function; and `folder/inner.mjs` exporting `x` and `read()`. Each test
 * makes one write through the api and the same write on a plain object of the same shape, reloads (in full, by the path
 * written, and by a path the write has nothing to do with), and reads the api as the plain object reads. The writes:
 * an array's `push`, an index set, an index delete and a `length` set; a member deleted from and one defined on a nested
 * object; a member deleted from the api root; a member deleted from a file's node and from a folder's node.
 * @module tests/vitests/suites/lifecycle/reload-keeps-deletes
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-keeps-deletes");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "folder"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data.mjs"),
		`export const list = [1, 2];\nexport const cfg = { nested: { a: 1 } };\nexport const gone = 1;\n`
	);
	writeFileSync(path.join(BASE, "other.mjs"), `export function o() {\n\treturn "o";\n}\n`);
	writeFileSync(path.join(BASE, "drop.mjs"), `export function d() {\n\treturn "d";\n}\n`);
	writeFileSync(path.join(BASE, "folder", "inner.mjs"), `export const x = 1;\nexport function read() {\n\treturn "read";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * A plain object shaped as the fixture's api.
 * @returns {object} The object.
 */
function plain() {
	return {
		data: { list: [1, 2], cfg: { nested: { a: 1 } }, gone: 1 },
		other: { o: () => "o" },
		drop: { d: () => "d" },
		folder: { inner: { x: 1, read: () => "read" } }
	};
}

/**
 * The array as its reader sees it: its elements, its length and the positions it holds.
 * @param {object} target - The api or the plain object.
 * @returns {object} What was read.
 */
const readList = (target) => ({ items: [...target.data.list], length: target.data.list.length, keys: Object.keys(target.data.list) });

const writes = [
	{ name: "an array's push", path: "data", write: (t) => t.data.list.push(3), read: readList },
	{
		name: "an array's index set",
		path: "data",
		write: (t) => {
			t.data.list[0] = 9;
		},
		read: readList
	},
	{
		name: "an array's index delete",
		path: "data",
		write: (t) => {
			delete t.data.list[1];
		},
		read: readList
	},
	{
		name: "an array's length set",
		path: "data",
		write: (t) => {
			t.data.list.length = 1;
		},
		read: readList
	},
	{
		name: "a nested member deleted",
		path: "data",
		write: (t) => {
			delete t.data.cfg.nested.a;
		},
		read: (t) => ({ has: "a" in t.data.cfg.nested, a: t.data.cfg.nested.a, keys: Object.keys(t.data.cfg.nested) })
	},
	{
		name: "a nested member defined",
		path: "data",
		write: (t) => {
			Object.defineProperty(t.data.cfg.nested, "b", { value: 2, writable: true, enumerable: true, configurable: true });
		},
		read: (t) => ({ b: t.data.cfg.nested.b, keys: Object.keys(t.data.cfg.nested) })
	},
	{
		name: "a member deleted from the api root",
		// The deleted member has no path left to reload by.
		path: null,
		write: (t) => {
			delete t.drop;
		},
		read: (t) => ({ has: "drop" in t, drop: t.drop, other: typeof t.other.o })
	},
	{
		name: "a member deleted from a file's node",
		path: "data",
		write: (t) => {
			delete t.data.gone;
		},
		read: (t) => ({ has: "gone" in t.data, keys: Object.keys(t.data).sort() })
	},
	{
		name: "a member deleted from a folder's node",
		path: "folder.inner",
		write: (t) => {
			delete t.folder.inner.x;
		},
		read: (t) => ({ has: "x" in t.folder.inner, keys: Object.keys(t.folder.inner).sort() })
	}
];

const reloads = [
	{ name: "a full reload", run: (api) => api.slothlet.reload() },
	{ name: "a reload by the path written", byPath: true, run: (api, write) => api.slothlet.api.reload(write.path) },
	{ name: "a reload of an unrelated path", run: (api) => api.slothlet.api.reload("other") }
];

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * Load the nodes the reads go through, as a lazy api loads them on first access.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function load(api) {
	await api.data;
	await api.folder.inner;
}

describe.each(configs)("a reload keeps deletions and array changes > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	describe.each(reloads)("$name", (reload) => {
		const cases = reload.byPath ? writes.filter((write) => write.path !== null) : writes;

		it.each(cases)("keeps $name", async (write) => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await load(api);
			const reference = plain();
			write.write(reference);
			write.write(api);
			expect(write.read(api)).toEqual(write.read(reference));
			await reload.run(api, write);
			await load(api);
			expect(write.read(api)).toEqual(write.read(reference));
		});

		it.each(cases)("keeps $name across a second reload", async (write) => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			await load(api);
			const reference = plain();
			write.write(reference);
			write.write(api);
			await reload.run(api, write);
			await load(api);
			await reload.run(api, write);
			await load(api);
			expect(write.read(api)).toEqual(write.read(reference));
		});
	});

	it("keeps every write together across a reload of an unrelated path", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await load(api);
		const reference = plain();
		for (const target of [reference, api]) {
			for (const write of writes) write.write(target);
		}
		await api.slothlet.api.reload("other");
		await load(api);
		for (const write of writes) expect(write.read(api)).toEqual(write.read(reference));
	});

	it("leaves the module's members it did not change as the file has them", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await load(api);
		delete api.data.cfg.nested.a;
		await api.slothlet.reload();
		await load(api);
		expect([...api.data.list]).toEqual([1, 2]);
		expect(api.data.gone).toBe(1);
		expect(api.folder.inner.x).toBe(1);
		expect(await api.folder.inner.read()).toBe("read");
		expect(await api.other.o()).toBe("o");
	});

	it("drops them on restart()", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await load(api);
		api.data.list.push(3);
		delete api.data.cfg.nested.a;
		delete api.drop;
		await api.slothlet.restart();
		await load(api);
		expect([...api.data.list]).toEqual([1, 2]);
		expect("a" in api.data.cfg.nested).toBe(true);
		expect(await api.drop.d()).toBe("d");
	});
});
