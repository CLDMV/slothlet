/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/inspect-null-prototype-label.test.vitest.mjs
 *	@Date: 2026-12-21T00:44:53-08:00 (1797842693)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T02:00:27-08:00 (1797847227)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node holding a null-prototype object prints with the label plain JS gives it, whether the object refers back to itself, holds a nested object, or is reached as a member of another node (#1892).
 *
 * @description
 * Each expected text comes from the same file imported directly, so the node must print as the plain object does at depths 0, 1, 3 and null, in eager and lazy mode under both runtimes.
 *
 * @module tests/vitests/suites/api-manager/inspect-null-prototype-label
 */

import util from "node:util";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_null_proto_label");
const twin = async (file) => (await import(pathToFileURL(path.join(ROOT, file)).href)).default;
const DEPTHS = [0, 1, 3, null];

for (const { config, name } of getMatrixConfigs()) {
	describe(`a null-prototype object prints with its label > ${name}`, () => {
		let api;

		afterEach(async () => {
			if (api?.shutdown) await api.shutdown();
			api = null;
		});

		it.each(DEPTHS)("a self-cycling object, depth %s", async (depth) => {
			api = await slothlet({ ...config, base: ROOT, silent: true });
			const node = await api.cycle;
			expect(util.inspect(node, { depth })).toBe(util.inspect(await twin("cycle.mjs"), { depth }));
		});

		it.each(DEPTHS)("an object without a cycle, depth %s", async (depth) => {
			api = await slothlet({ ...config, base: ROOT, silent: true });
			const node = await api.plain;
			expect(util.inspect(node, { depth })).toBe(util.inspect(await twin("plain.mjs"), { depth }));
		});

		it.each(DEPTHS)("an object reached as a member of another node, depth %s", async (depth) => {
			api = await slothlet({ ...config, base: ROOT, silent: true });
			const box = await api.box;
			expect(util.inspect(box.m, { depth })).toBe(util.inspect((await twin("box.mjs")).m, { depth }));
			expect(util.inspect(box, { depth })).toBe(util.inspect(await twin("box.mjs"), { depth }));
		});
	});
}
