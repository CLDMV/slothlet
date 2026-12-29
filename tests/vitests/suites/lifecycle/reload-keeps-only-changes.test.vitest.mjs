/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-keeps-only-changes.test.vitest.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:43-08:00 (1798581103)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A reload keeps only a real change of a member's value or presence (#1132).
 *
 * @description
 * Fixture (written at run time): `box.mjs` exporting `items = [1, 2, 3]` and `config = { a: 1, b: 2 }`. Closing a
 * member (`Object.freeze`, `Object.seal`, `Object.preventExtensions`) and any other definition or assignment that
 * leaves its value and presence as they were change no member, so a reload gives the reloaded file's values; a
 * definition with a new value is a real change, so a reload keeps it, closed or not. A member closed before the
 * reload keeps the held reference closed, and the file's values win for a plain object member as they do for an
 * array's. Each case reloads by the module's path, in eager and lazy mode.
 * @module tests/vitests/suites/lifecycle/reload-keeps-only-changes
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "reload-keeps-only-changes");
const BASE = path.join(ROOT, "api");

const BOX = `const box = {\n\titems: [1, 2, 3],\n\tconfig: { a: 1, b: 2 }\n};\nexport default box;\nexport const peek = () => ({ items: [...box.items], config: { ...box.config } });\n`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	writeFileSync(path.join(BASE, "box.mjs"), BOX);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const closings = [
	{ name: "freeze", close: (member) => Object.freeze(member) },
	{ name: "seal", close: (member) => Object.seal(member) },
	{ name: "preventExtensions", close: (member) => Object.preventExtensions(member) }
];

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * Load the module the reads go through, as a lazy module loads on first access.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function load(api) {
	await api.box;
	api.box.items;
	api.box.config;
}

describe.each(configs)("a reload keeps only real member changes > $name", ({ mode, runtime }) => {
	let api;

	beforeEach(async () => {
		writeFileSync(path.join(BASE, "box.mjs"), BOX);
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await load(api);
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	describe.each(closings)("a $name before the reload", (closing) => {
		it("gives the reloaded file's values for an array", async () => {
			closing.close(api.box.items);
			writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("items: [1, 2, 3]", "items: [9, 8, 7]"));
			await api.slothlet.api.reload("box");
			await load(api);
			expect([...api.box.items]).toEqual([9, 8, 7]);
			expect(api.box.items.length).toBe(3);
		});

		it("gives the reloaded file's values for a plain object", async () => {
			closing.close(api.box.config);
			writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("a: 1, b: 2", "a: 9, b: 8"));
			await api.slothlet.api.reload("box");
			await load(api);
			expect(api.box.config).toEqual({ a: 9, b: 8 });
		});
	});

	it("does not keep a definition with the same value for an array", async () => {
		Object.defineProperty(api.box.items, "0", { value: 1, writable: true, enumerable: true, configurable: true });
		writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("items: [1, 2, 3]", "items: [9, 8, 7]"));
		await api.slothlet.api.reload("box");
		await load(api);
		expect([...api.box.items]).toEqual([9, 8, 7]);
	});

	it("does not keep a definition with the same value for a plain object", async () => {
		Object.defineProperty(api.box.config, "a", { value: 1, writable: true, enumerable: true, configurable: true });
		writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("a: 1, b: 2", "a: 9, b: 8"));
		await api.slothlet.api.reload("box");
		await load(api);
		expect(api.box.config).toEqual({ a: 9, b: 8 });
	});

	it("keeps a new value defined before an array was closed", async () => {
		Object.defineProperty(api.box.items, "0", { value: 7, writable: true, enumerable: true, configurable: true });
		Object.freeze(api.box.items);
		writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("items: [1, 2, 3]", "items: [9, 8, 7]"));
		await api.slothlet.api.reload("box");
		await load(api);
		expect([...api.box.items]).toEqual([7, 8, 7]);
	});

	it("keeps a new value defined before a plain object was closed", async () => {
		Object.defineProperty(api.box.config, "a", { value: 7, writable: true, enumerable: true, configurable: true });
		Object.freeze(api.box.config);
		writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("a: 1, b: 2", "a: 9, b: 8"));
		await api.slothlet.api.reload("box");
		await load(api);
		expect(api.box.config).toEqual({ a: 7, b: 8 });
	});

	it("gives the reloaded file's values for an array frozen through a held reference", async () => {
		const items = api.box.items;
		Object.freeze(items);
		writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("items: [1, 2, 3]", "items: [9, 8, 7]"));
		await api.slothlet.api.reload("box");
		await load(api);
		expect([...api.box.items]).toEqual([9, 8, 7]);
		expect(() => {
			items[0] = 5;
		}).toThrow(TypeError);
		expect(() => {
			delete items[1];
		}).toThrow(TypeError);
	});

	it("gives the reloaded file's values for a plain object frozen through a held reference", async () => {
		const config = api.box.config;
		Object.freeze(config);
		writeFileSync(path.join(BASE, "box.mjs"), BOX.replace("a: 1, b: 2", "a: 9, b: 8"));
		await api.slothlet.api.reload("box");
		await load(api);
		expect(api.box.config).toEqual({ a: 9, b: 8 });
		expect(() => {
			config.a = 5;
		}).toThrow(TypeError);
		expect(() => {
			delete config.b;
		}).toThrow(TypeError);
	});
});
