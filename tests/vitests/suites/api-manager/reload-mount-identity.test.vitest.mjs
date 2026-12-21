/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-mount-identity.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T00:00:00-08:00 (1797148800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload of a mount keeps the nodes held below it, in eager and lazy mode alike (#1446).
 *
 * @description
 * With a module mounted at `m`, `reload("m")` and `reload("m.d1.d2")` both leave a reference held to `m.d1.d2`, to its leaf
 * and to a node below `m.d1.d2.other` the same object as a fresh read gives, and the reference answers with the new file.
 *
 * @module tests/vitests/suites/api-manager/reload-mount-identity
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const seen = new Set();
const CONFIGS = getMatrixConfigs().filter(({ config }) => {
	const key = `${config.mode}/${config.runtime}`;
	if (seen.has(key)) return false;
	seen.add(key);
	return true;
});

const fn = (value) => `export function f() {\n\treturn "${value}";\n}\n`;

for (const { config, name } of CONFIGS) {
	describe(`a reload of a mount keeps the nodes held below it (#1446) - ${name}`, () => {
		let api = null;
		let root = null;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		it.each(["m", "m.d1.d2"])("reload(%s): the held nodes are the nodes, and answer with the new file", async (reloadPath) => {
			root = makeTestTmpDirSync("reload-mount-identity");
			const tree = path.join(root, "tree");
			for (const [rel, text] of Object.entries({
				"d1/top.mjs": fn("top"),
				"d1/d2/leaf.mjs": fn("v1"),
				"d1/d2/other/x.mjs": fn("x1")
			})) {
				mkdirSync(path.dirname(path.join(tree, rel)), { recursive: true });
				writeFileSync(path.join(tree, rel), text);
			}
			mkdirSync(path.join(root, "base"), { recursive: true });
			writeFileSync(path.join(root, "base", "b.mjs"), fn("b"));
			const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
			api = await slothlet({ ...config, base: path.join(root, "base"), silent: true, api: apiConfig });
			await api.slothlet.api.add("m", tree, { id: "mount-1" });
			expect(await api.m.d1.d2.leaf.f()).toBe("v1");
			expect(await api.m.d1.d2.other.x.f()).toBe("x1");
			const held = { d2: api.m.d1.d2, leaf: api.m.d1.d2.leaf, x: api.m.d1.d2.other.x };
			writeFileSync(path.join(tree, "d1/d2/leaf.mjs"), fn("v2"));
			await api.slothlet.api.reload(reloadPath);
			// Lazy: a folder is awaited before the nodes below it are read, as a reference to an unloaded one is a stand-in.
			await api.m;
			await api.m.d1;
			await api.m.d1.d2;
			await api.m.d1.d2.other;
			expect(await held.leaf.f()).toBe("v2");
			expect(await api.m.d1.d2.leaf.f()).toBe("v2");
			expect(api.m.d1.d2).toBe(held.d2);
			expect(api.m.d1.d2.leaf).toBe(held.leaf);
			expect(api.m.d1.d2.other.x).toBe(held.x);
		});
	});
}
