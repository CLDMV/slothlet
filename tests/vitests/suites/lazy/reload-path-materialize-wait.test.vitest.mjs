/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-path-materialize-wait.test.vitest.mjs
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
 * @fileoverview The materialization count stays whole across a reload of a path in lazy mode (#588, #1449).
 *
 * @description
 * With `loader.materialize` on, every lazy node loads in the background. A reload of a folder (or a path inside one) resets
 * the nodes it rebuilds to unloaded, and they load in the background again, so `materialize.wait()` resolves and
 * `remaining` is 0 once they have, however many reloads came before.
 *
 * @module tests/vitests/suites/lazy/reload-path-materialize-wait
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
	if (config.mode !== "lazy") return false;
	const key = `${config.mode}/${config.runtime}`;
	if (seen.has(key)) return false;
	seen.add(key);
	return true;
});

const FILES = {
	"d1/top.mjs": 'export function top() { return "t1"; }\n',
	"d1/d2/leaf.mjs": 'export function run() { return "v1"; }\n',
	"d1/d2/d3/deep.mjs": 'export function deep() { return "d1"; }\n',
	"d1/d2/d3/deeper.mjs": 'export function deeper() { return "dd1"; }\n'
};

for (const { config, name } of CONFIGS) {
	describe(`materialize.wait after a reload of a path (#588) - ${name}`, () => {
		let api = null;
		let root = null;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		const settled = async () => {
			const timer = new Promise((resolve) => setTimeout(resolve, 15000, "timeout"));
			return Promise.race([api.slothlet.materialize.wait().then(() => "done"), timer]);
		};

		it.each(["d1.d2", "d1.d2.d3", "d1.d2.leaf", "d1.d2.d3.deep"])("resolves after reload(%s), twice over", async (reloadPath) => {
			root = makeTestTmpDirSync("reload-path-materialize-wait");
			for (const [rel, text] of Object.entries(FILES)) {
				mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
				writeFileSync(path.join(root, rel), text);
			}
			const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
			api = await slothlet({ ...config, base: root, silent: true, api: apiConfig, loader: { ...config.loader, materialize: true } });
			expect(await settled()).toBe("done");
			for (let round = 0; round < 2; round++) {
				await api.slothlet.api.reload(reloadPath);
				expect(await settled()).toBe("done");
				expect(api.slothlet.materialize.get().remaining).toBe(0);
			}
			expect(await api.d1.d2.leaf.run()).toBe("v1");
		});
	});
}
