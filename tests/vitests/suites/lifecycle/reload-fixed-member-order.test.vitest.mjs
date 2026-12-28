/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-fixed-member-order.test.vitest.mjs
 *	@Date: 2026-12-27T20:04:54-08:00 (1798430694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:04:54-08:00 (1798430694)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload by path or folder keeps the order of the keys on a node holding a non-configurable member (#2530).
 * @description
 * A member made non-configurable at runtime cannot move on the node that holds it. An eager reload keeps that node, so
 * the expected order is what assigning the reloaded file's members onto a plain object in place gives: the standing
 * members where they are, a new one last. A lazy reload loads the node again, and a member only code wrote stands after
 * the file's members (docs/RELOAD.md).
 * @module tests/vitests/suites/lifecycle/reload-fixed-member-order
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const RELOADS = [
	["the path", (api) => api.slothlet.api.reload("ns.m")],
	["the folder", (api) => api.slothlet.api.reload("ns")]
];
const source = (names) => names.map((name, index) => `export const ${name} = ${index};\n`).join("");

describe.each(CONFIGS)("a reload beside a non-configurable member ($mode, $runtime)", (config) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load `ns/m.mjs` exporting `a`, `b` and `c`, delete `c`, and fix a member `nc` on the node.
	 * @returns {Promise<string>} The file's path.
	 */
	async function boot() {
		root = makeTestTmpDirSync("reload-fixed-member-order");
		mkdirSync(path.join(root, "ns"), { recursive: true });
		const file = path.join(root, "ns", "m.mjs");
		writeFileSync(file, source(["a", "b", "c"]));
		writeFileSync(path.join(root, "ns", "other.mjs"), "export const o = 1;\n");
		api = await slothlet({ base: root, ...config, silent: true, api: { mutations: { freeze: true } } });
		await api.ns.m.a;
		delete api.ns.m.c;
		Object.defineProperty(api.ns.m, "nc", { value: 1, enumerable: true, configurable: false });
		return file;
	}

	it.each(RELOADS)("keeps the order when %s is reloaded", async (_label, reload) => {
		const file = await boot();
		writeFileSync(file, source(["a", "b", "c"]));
		await reload(api);
		await api.ns.m.a;
		expect(Object.keys(api.ns.m)).toEqual(["a", "b", "nc"]);
	});

	it.each(RELOADS)("puts a member the file has gained last when %s is reloaded", async (_label, reload) => {
		const file = await boot();
		writeFileSync(file, source(["a", "b", "c", "d"]));
		await reload(api);
		await api.ns.m.a;
		expect(Object.keys(api.ns.m)).toEqual(config.mode === "eager" ? ["a", "b", "nc", "d"] : ["a", "b", "d", "nc"]);
	});
});
