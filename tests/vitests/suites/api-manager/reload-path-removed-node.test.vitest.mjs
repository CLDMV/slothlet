/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-path-removed-node.test.vitest.mjs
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
 * @fileoverview A reload by path takes off only the node of a file it no longer finds (#1449).
 *
 * @description
 * A file the reload no longer finds leaves the api as `api.remove` leaves a node: a reference held to it stops answering.
 * Only that node and its own children go. A node written onto it (an alias of another node, a reference to a node of
 * another folder, a reference to itself) is not its child and stays what it is.
 *
 * @module tests/vitests/suites/api-manager/reload-path-removed-node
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

const FILES = {
	"d1/d2/f.mjs": 'export function f() { return "f1"; }\n',
	"d1/d2/g.mjs": 'export function g() { return "g1"; }\n',
	"d1/top.mjs": 'export function top() { return "t1"; }\n',
	"o/o.mjs": 'export function o() { return "o1"; }\n',
	"o/p.mjs": 'export function p() { return "p1"; }\n'
};

for (const { config, name } of CONFIGS) {
	describe(`reload by path and a removed file's node (#1449) - ${name}`, () => {
		let api = null;
		let root = null;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		/**
		 * Build the tree, load everything, and return what the rows keep.
		 * @returns {Promise<object>} The kept references.
		 */
		async function build() {
			root = makeTestTmpDirSync("reload-path-removed-node");
			for (const [rel, text] of Object.entries(FILES)) {
				mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
				writeFileSync(path.join(root, rel), text);
			}
			const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
			api = await slothlet({ ...config, base: root, silent: true, api: apiConfig });
			expect(await api.d1.d2.f.f()).toBe("f1");
			expect(await api.d1.d2.g.g()).toBe("g1");
			expect(await api.d1.top.top()).toBe("t1");
			expect(await api.o.o.o()).toBe("o1");
			expect(await api.o.p.p()).toBe("p1");
			return { g: api.d1.d2.g, o: api.o, top: api.d1.top };
		}

		const reloadWithoutG = async () => {
			rmSync(path.join(root, "d1/d2/g.mjs"));
			await api.slothlet.api.reload("d1.d2.f");
		};

		it("a node written onto the removed one as an alias of another folder's node is not taken off", async () => {
			const kept = await build();
			api.d1.d2.g.alias = api.o;
			await reloadWithoutG();
			expect(api.o).toBe(kept.o);
			expect(await api.o.o.o()).toBe("o1");
			expect(await api.o.p.p()).toBe("p1");
		});

		it("a reference to another node written onto the removed one leaves that node answering", async () => {
			const kept = await build();
			api.d1.d2.g.top = api.d1.top;
			await reloadWithoutG();
			expect(api.d1.top).toBe(kept.top);
			expect(await api.d1.top.top()).toBe("t1");
		});

		it("a reference of the removed node to itself ends the walk", async () => {
			const kept = await build();
			api.d1.d2.g.me = api.d1.d2.g;
			await reloadWithoutG();
			expect(await api.d1.d2.f.f()).toBe("f1");
			expect(kept.g).toBeDefined();
		});

		it("the removed node itself stops answering through a held reference", async () => {
			const kept = await build();
			await reloadWithoutG();
			expect(api.d1.d2.g).toBeUndefined();
			await expect(Promise.resolve().then(() => kept.g.g())).rejects.toThrow();
		});
	});
}
