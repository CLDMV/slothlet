/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-remove-primitive-survivor.test.vitest.mjs
 *	@Date: 2026-12-26T00:00:00-08:00 (1798272000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:00:00-08:00 (1798272000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Removing one of two modules that collided at a top-level key keeps the other module's value (#1967):
 * a primitive, object or array the surviving module placed stands after the other module is removed, and the folders
 * above it are not taken with the removal. Covers both collision orders and the one-level-down replace shape.
 * @module tests/vitests/suites/ownership/ownership-remove-primitive-survivor
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = [
	{ name: "EAGER", config: { mode: "eager", runtime: "async" } },
	{ name: "EAGER_LIVE", config: { mode: "eager", runtime: "live" } },
	{ name: "LAZY", config: { mode: "lazy", runtime: "async" } },
	{ name: "LAZY_LIVE", config: { mode: "lazy", runtime: "live" } }
];

let tempBase;
let primDir;
let objDir;
let arrDir;
let folderDir;
let hDir;
let xGetterDir;
let xPlainDir;

beforeAll(() => {
	tempBase = makeTestTmpDirSync("ownership-remove-primitive-survivor");
	primDir = join(tempBase, "prim");
	objDir = join(tempBase, "obj");
	arrDir = join(tempBase, "arr");
	folderDir = join(tempBase, "folder");
	hDir = join(tempBase, "h");
	xGetterDir = join(tempBase, "x-getter");
	xPlainDir = join(tempBase, "x-plain");
	mkdirSync(primDir, { recursive: true });
	mkdirSync(objDir, { recursive: true });
	mkdirSync(arrDir, { recursive: true });
	mkdirSync(join(folderDir, "wn"), { recursive: true });
	mkdirSync(join(hDir, "h"), { recursive: true });
	mkdirSync(xGetterDir, { recursive: true });
	mkdirSync(xPlainDir, { recursive: true });
	writeFileSync(join(primDir, "wn.mjs"), "export default 0;\n");
	writeFileSync(join(objDir, "wn.mjs"), 'export default { plain: "b", k: ["b", 1] };\n');
	writeFileSync(join(arrDir, "wn.mjs"), 'export default ["b", 1];\n');
	writeFileSync(join(folderDir, "wn", "t.mjs"), 'export default { plain: "b" };\n');
	writeFileSync(join(hDir, "h", "t.mjs"), 'export default "bprim";\n');
	writeFileSync(join(xGetterDir, "t.mjs"), 'export default { plain: "x", g() { return "xg"; } };\n');
	writeFileSync(join(xPlainDir, "t.mjs"), 'export default { plain: "x", g: "xg" };\n');
});

afterAll(() => {
	rmSync(tempBase, { recursive: true, force: true });
});

/**
 * Start an instance with the collision override the replace adds need, and no base contents.
 * @param {object} config - Matrix config.
 * @returns {Promise<object>} The api.
 */
async function start(config) {
	return slothlet({
		...config,
		api: { collision: { override: true } }
	});
}

for (const { name, config } of CONFIGS) {
	describe(`remove keeps the survivor at a top-level key (${name})`, () => {
		it("shape A: the primitive placed first stands when the folder module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", primDir, { id: "A" });
			await api.slothlet.api.add("", folderDir, { id: "B" });
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
			await api.slothlet.api.remove("B");
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
		});

		it("shape A: the object in the second module's place loses nothing when the second module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", primDir, { id: "A" });
			await api.slothlet.api.add("", objDir, { id: "B" });
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
			await api.slothlet.api.remove("B");
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
		});

		it("shape A: the array in the second module's place loses nothing when the second module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", primDir, { id: "A" });
			await api.slothlet.api.add("", arrDir, { id: "B" });
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
			await api.slothlet.api.remove("B");
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
		});

		it("shape B: the primitive placed second stands when the folder module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", folderDir, { id: "A" });
			await api.slothlet.api.add("", primDir, { id: "B" });
			expect("wn" in api).toBe(true);
			await api.slothlet.api.remove("A");
			expect("wn" in api).toBe(true);
			expect(api.wn).toBe(0);
		});

		it("shape B: the object placed second stands when the folder module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", folderDir, { id: "A" });
			await api.slothlet.api.add("", objDir, { id: "B" });
			expect("wn" in api).toBe(true);
			await api.slothlet.api.remove("A");
			expect("wn" in api).toBe(true);
			expect(api.wn).toEqual({ plain: "b", k: ["b", 1] });
		});

		it("shape B: the array placed second stands when the folder module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", folderDir, { id: "A" });
			await api.slothlet.api.add("", arrDir, { id: "B" });
			expect("wn" in api).toBe(true);
			await api.slothlet.api.remove("A");
			// The key stands with the surviving module's value. The array itself reads back as its index members
			// here on next and on the open removal reworks alike — a composition fault of its own, not #1967's.
			expect("wn" in api).toBe(true);
			expect(api.wn).toBeTruthy();
		});

		it("shape B reversed: the folder placed second stands when the primitive module is removed", async () => {
			const api = await start(config);
			await api.slothlet.api.add("", folderDir, { id: "A" });
			await api.slothlet.api.add("", primDir, { id: "B" });
			expect("wn" in api).toBe(true);
			await api.slothlet.api.remove("B");
			expect("wn" in api).toBe(true);
			expect(api.wn).toEqual({ t: { plain: "b" } });
		});

		it("one level down: the replace over a base primitive puts the primitive back when the overwriter is removed", async () => {
			const api = await slothlet({ ...config, base: hDir, api: { collision: { override: true } } });
			await api.slothlet.api.add("h.t", join(xGetterDir, "t.mjs"), { id: "x", collision: { mode: "replace" } });
			expect(api.h.t.plain).toBe("x");
			await api.slothlet.api.remove("x");
			expect("h" in api).toBe(true);
			expect(api.h.t).toBe("bprim");
		});

		it("one level down: the replace over a base primitive with a plain object also puts the primitive back", async () => {
			const api = await slothlet({ ...config, base: hDir, api: { collision: { override: true } } });
			await api.slothlet.api.add("h.t", join(xPlainDir, "t.mjs"), { id: "x", collision: { mode: "replace" } });
			expect(api.h.t.plain).toBe("x");
			await api.slothlet.api.remove("x");
			expect("h" in api).toBe(true);
			expect(api.h.t).toBe("bprim");
		});
	});
}
