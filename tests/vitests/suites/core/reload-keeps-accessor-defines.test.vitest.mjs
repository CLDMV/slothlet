/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-keeps-accessor-defines.test.vitest.mjs
 *	@Date: 2026-12-12T04:56:57-08:00 (1797080217)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:03:58-08:00 (1797080638)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor defined at runtime is kept across a reload, as a value definition is (#1385).
 * @description
 * A member defined with `Object.defineProperty` at runtime is kept by a reload (a value definition is, since #1291);
 * an accessor definition — `get` and `set` — was not: a reload that rebuilds the node (a lazy node's reload, an eager
 * full reload) dropped it, while the members its setter wrote were kept. The rows hold the accessor to the same
 * promise as a value definition: kept in both modes, across a path reload and a full reload and any number of them,
 * with `get` and `set` the same functions they were and `enumerable`/`configurable` as defined. An accessor the
 * module's file has stays as the file has it — the reload rebuilds it from the file, and a runtime accessor defined
 * beside it is kept beside it.
 *
 * Fixture (written at run time): `holder/holder.mjs` exporting `top()`, and `holder/deep/inner.mjs` whose default
 * export is an object holding the file's own accessor `g` and a data member `n`.
 *
 * @module tests/vitests/suites/core/reload-keeps-accessor-defines
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-keeps-accessor-defines");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "holder", "deep"), { recursive: true });
	writeFileSync(path.join(BASE, "holder", "holder.mjs"), `export function top() {\n\treturn "top";\n}\n`);
	writeFileSync(path.join(BASE, "holder", "deep", "inner.mjs"), `export default {\n\tget g() {\n\t\treturn 1;\n\t},\n\tn: 2\n};\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * The accessor descriptor the rows define, from fresh get/set functions each row owns.
 * @returns {{get: () => unknown, set: (v: unknown) => void}} The descriptor's accessors.
 */
function accessors() {
	const get = function () {
		return this._v;
	};
	const set = function (v) {
		this._v = v;
	};
	return { get, set };
}

/**
 * Assert the member stands as the node held it when it was defined: the same functions, the same flags, answering
 * through the getter. The functions are the node's own, not the raw ones the row passed — the node adopts a runtime
 * accessor so it runs as the module's does (#597), and what a reload must keep is the functions the node held.
 * @param {object} node - The node to read the descriptor off.
 * @param {string} key - The member's name.
 * @param {() => unknown} get - The getter as the node held it at definition.
 * @param {(v: unknown) => void} set - The setter as the node held it at definition.
 * @param {unknown} expected - What the getter should answer.
 * @returns {void}
 */
function expectKept(node, key, get, set, expected) {
	const descriptor = Object.getOwnPropertyDescriptor(node, key);
	expect(descriptor).toBeDefined();
	expect(descriptor.get).toBe(get);
	expect(descriptor.set).toBe(set);
	expect(descriptor.enumerable).toBe(true);
	expect(descriptor.configurable).toBe(true);
	expect(node[key]).toBe(expected);
}

describe.each(configs)("a runtime accessor definition is kept across reloads — $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		await new Promise((r) => setTimeout(r, 30));
	});

	it("keeps an accessor defined on a folder node across a path reload and a full reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const deep = await api.holder.deep;
		const { get, set } = accessors();
		Object.defineProperty(deep, "acc", { get, set, enumerable: true, configurable: true });
		deep.acc = 5;
		const held = Object.getOwnPropertyDescriptor(deep, "acc");
		expect(held.get).toBeTypeOf("function");
		expect(held.set).toBeTypeOf("function");
		await api.slothlet.api.reload("holder");
		const afterPath = await api.holder.deep;
		expectKept(afterPath, "acc", held.get, held.set, 5);
		await api.slothlet.reload();
		const afterFull = await api.holder.deep;
		expectKept(afterFull, "acc", held.get, held.set, 5);
		await api.slothlet.api.reload("holder");
		expectKept(await api.holder.deep, "acc", held.get, held.set, 5);
	});

	it("keeps an accessor defined on a leaf node across a path reload and a full reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const inner = await api.holder.deep.inner;
		const { get, set } = accessors();
		Object.defineProperty(inner, "acc", { get, set, enumerable: true, configurable: true });
		inner.acc = 5;
		const held = Object.getOwnPropertyDescriptor(inner, "acc");
		expect(held.get).toBeTypeOf("function");
		expect(held.set).toBeTypeOf("function");
		await api.slothlet.api.reload("holder");
		const afterPath = await api.holder.deep.inner;
		expectKept(afterPath, "acc", held.get, held.set, 5);
		await api.slothlet.reload();
		const afterFull = await api.holder.deep.inner;
		expectKept(afterFull, "acc", held.get, held.set, 5);
	});

	it("keeps an accessor defined before a lazy node loads", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const unloaded = api.holder.deep;
		const { get, set } = accessors();
		Object.defineProperty(unloaded, "acc", { get, set, enumerable: true, configurable: true });
		unloaded.acc = 5;
		const loaded = await unloaded;
		expect(loaded.acc).toBe(5);
		const held = Object.getOwnPropertyDescriptor(loaded, "acc");
		expect(held.get).toBeTypeOf("function");
		expect(held.set).toBeTypeOf("function");
		await api.slothlet.api.reload("holder");
		const afterPath = await api.holder.deep;
		expectKept(afterPath, "acc", held.get, held.set, 5);
		await api.slothlet.reload();
		expectKept(await api.holder.deep, "acc", held.get, held.set, 5);
	});

	it("keeps a runtime accessor beside the accessor the module's file has, and the file's stays as the file has it", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const inner = await api.holder.deep.inner;
		expect(inner.g).toBe(1);
		const { get, set } = accessors();
		Object.defineProperty(inner, "acc", { get, set, enumerable: true, configurable: true });
		inner.acc = 7;
		const held = Object.getOwnPropertyDescriptor(inner, "acc");
		expect(held.get).toBeTypeOf("function");
		await api.slothlet.api.reload("holder");
		let reloaded = await api.holder.deep.inner;
		// The file's accessor is the file's: still an accessor, still answering as the file has it.
		expect(typeof Object.getOwnPropertyDescriptor(reloaded, "g")?.get).toBe("function");
		expect(reloaded.g).toBe(1);
		expectKept(reloaded, "acc", held.get, held.set, 7);
		await api.slothlet.reload();
		reloaded = await api.holder.deep.inner;
		expect(typeof Object.getOwnPropertyDescriptor(reloaded, "g")?.get).toBe("function");
		expect(reloaded.g).toBe(1);
		expectKept(reloaded, "acc", held.get, held.set, 7);
	});

	it("keeps an accessor over a private member working across reloads with permissions on", async () => {
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			// The test runner compiles the module files it loads through `vm`, so the reload's compile needs the code
			// capability open to the modules, as in the other reload-under-permissions suites; `private.host: "allow"`
			// lets the row read the private member the accessor's setter wrote.
			permissions: {
				policy: "allow",
				private: { host: "allow" },
				rules: [{ caller: "**", target: "capability:code", effect: "allow" }]
			}
		});
		const deep = await api.holder.deep;
		const { get, set } = accessors();
		Object.defineProperty(deep, "acc", { get, set, enumerable: true, configurable: true });
		deep.acc = 5;
		expect(deep.acc).toBe(5);
		expect(deep._v).toBe(5);
		const held = Object.getOwnPropertyDescriptor(deep, "acc");
		expect(held.get).toBeTypeOf("function");
		await api.slothlet.api.reload("holder");
		const afterPath = await api.holder.deep;
		expectKept(afterPath, "acc", held.get, held.set, 5);
		expect(afterPath._v).toBe(5);
		afterPath.acc = 9;
		expect(afterPath._v).toBe(9);
		await api.slothlet.reload();
		const afterFull = await api.holder.deep;
		expectKept(afterFull, "acc", held.get, held.set, 9);
		expect(afterFull._v).toBe(9);
	});
});
