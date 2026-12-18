/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-reload-keeps-folder-above.test.vitest.mjs
 *	@Date: 2026-12-17T23:37:10-08:00 (1797579430)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:02:25-08:00 (1797580945)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload of a nested folder leaves the folder above it and its untouched neighbours alone (#1449).
 *
 * @description
 * Fixture (written at run time): `d1/d2/leaf.mjs`, `d1/other.mjs`, `d1/sib/s.mjs` and `d1/top.mjs`. A reference to
 * `api.d1` (the folder above the reloaded path), to its neighbours `d1.sib`, `d1.sib.s` and `d1.top`, and to the
 * reloaded folder `d1.d2` itself is taken, the subtree is loaded and written to, then
 * `api.slothlet.api.reload("d1.d2")` runs. Every one of those nodes stays the same object — only `d1.d2` and the
 * nodes below it are reloaded — and the writes and the held leaf keep answering, in eager mode and in lazy mode,
 * on both runtimes.
 * @module tests/vitests/suites/lazy/lazy-reload-keeps-folder-above
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "lazy-reload-keeps-folder-above");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "d1", "d2"), { recursive: true });
	mkdirSync(path.join(BASE, "d1", "sib"), { recursive: true });
	writeFileSync(path.join(BASE, "d1", "d2", "leaf.mjs"), `export const x = 1;\nexport function read() {\n\treturn "leaf-read";\n}\n`);
	writeFileSync(path.join(BASE, "d1", "other.mjs"), `export const o = 2;\n`);
	writeFileSync(path.join(BASE, "d1", "sib", "s.mjs"), `export const s = 3;\n`);
	writeFileSync(path.join(BASE, "d1", "top.mjs"), `export function top() {\n\treturn "top";\n}\n`);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime, name: `${mode} / ${runtime}` })));

/**
 * Load the fixture's subtree and write onto the nodes the reload must not disturb.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function loadAndWrite(api) {
	await api.d1.d2.leaf;
	await api.d1.sib.s;
	await api.d1.top;
	await api.d1.other;
	api.d1.extra = "on-d1";
	api.d1.sib.extra = "on-sib";
}

describe.each(configs)("a reload of d1.d2 leaves d1 alone > $name", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	it("keeps the folder above the reloaded path", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		const d1 = api.d1;
		await api.slothlet.api.reload("d1.d2");
		expect(api.d1).toBe(d1);
	});

	it("keeps the sibling folder node", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		const sib = api.d1.sib;
		await api.slothlet.api.reload("d1.d2");
		expect(api.d1.sib).toBe(sib);
	});

	it("keeps the sibling folder's child node", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		const s = api.d1.sib.s;
		await api.slothlet.api.reload("d1.d2");
		expect(api.d1.sib.s).toBe(s);
	});

	it("keeps a module file's node beside the reloaded folder", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		const top = api.d1.top;
		await api.slothlet.api.reload("d1.d2");
		expect(api.d1.top).toBe(top);
	});

	it("keeps the reloaded folder's own node", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		const d2 = api.d1.d2;
		await api.slothlet.api.reload("d1.d2");
		expect(api.d1.d2).toBe(d2);
	});

	it("keeps a held leaf node answering after the reload", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		const leaf = api.d1.d2.leaf;
		await api.slothlet.api.reload("d1.d2");
		await api.d1.d2.leaf;
		expect(await leaf.read()).toBe("leaf-read");
	});

	it("keeps a write on the folder above", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		await api.slothlet.api.reload("d1.d2");
		await api.d1.d2.leaf;
		expect(api.d1.extra).toBe("on-d1");
	});

	it("keeps a write on the sibling folder", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true });
		await loadAndWrite(api);
		await api.slothlet.api.reload("d1.d2");
		await api.d1.sib.s;
		expect(api.d1.sib.extra).toBe("on-sib");
	});
});
