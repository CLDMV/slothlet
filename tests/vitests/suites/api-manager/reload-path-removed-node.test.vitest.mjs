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
			expect(await api.d1.d2.f()).toBe("f1");
			expect(await api.d1.d2.g()).toBe("g1");
			expect(await api.d1.top()).toBe("t1");
			expect(await api.o.o()).toBe("o1");
			expect(await api.o.p()).toBe("p1");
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
			expect(await api.o.o()).toBe("o1");
			expect(await api.o.p()).toBe("p1");
		});

		it("a reference to another node written onto the removed one leaves that node answering", async () => {
			const kept = await build();
			api.d1.d2.g.top = api.d1.top;
			await reloadWithoutG();
			expect(api.d1.top).toBe(kept.top);
			expect(await api.d1.top()).toBe("t1");
		});

		it("a reference of the removed node to itself ends the walk", async () => {
			const kept = await build();
			api.d1.d2.g.me = api.d1.d2.g;
			await reloadWithoutG();
			expect(await api.d1.d2.f()).toBe("f1");
			expect(kept.g).toBeDefined();
		});

		it("the removed node itself stops answering through a held reference", async () => {
			const kept = await build();
			await reloadWithoutG();
			// In lazy mode the node is unloaded again after the reload, so a sync read of the member it lost
			// hands back the node's stand-in (as on next, where the whole module is unloaded); read awaited,
			// the member is gone. In eager mode the applied node answers undefined at once.
			if (config.mode === "lazy") {
				await expect(Promise.resolve().then(() => api.d1.d2.g)).resolves.toBeUndefined();
			} else {
				expect(api.d1.d2.g).toBeUndefined();
			}
			await expect(Promise.resolve().then(() => kept.g())).rejects.toThrow();
		});

		describe("a replace-mode add made while a path reloads", () => {
			/**
			 * Build the tree with a module mounted at `m` holding two files, then replace it with one holding the first only,
			 * with or without a reload of another path running at the same time.
			 * @param {number|null} withReload - When a number, `d1.d2.f` reloads and the add starts after that many turns of the event loop; null for the add alone.
			 * @returns {Promise<{a: boolean, b: boolean}>} Whether a reference held to each member of `m` still answers afterwards.
			 */
			async function replaceAdd(withReload) {
				root = makeTestTmpDirSync("reload-path-removed-node");
				for (const [rel, text] of Object.entries(FILES)) {
					mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
					writeFileSync(path.join(root, rel), text);
				}
				const first = path.join(root, "..", `${path.basename(root)}-m1`);
				const second = path.join(root, "..", `${path.basename(root)}-m2`);
				mkdirSync(first, { recursive: true });
				mkdirSync(second, { recursive: true });
				writeFileSync(path.join(first, "a.mjs"), 'export function a() { return "a1"; }\n');
				writeFileSync(path.join(first, "b.mjs"), 'export function b() { return "b1"; }\n');
				writeFileSync(path.join(second, "a.mjs"), 'export function a() { return "a2"; }\n');
				try {
					const apiConfig = {
						...config.api,
						collision: { mode: { initial: "merge", api: "replace" } },
						mutations: { add: true, remove: true, reload: true }
					};
					api = await slothlet({ ...config, base: root, silent: true, api: apiConfig });
					await api.slothlet.api.add("m", first, { id: "m1" });
					expect(await api.m.b()).toBe("b1");
					const heldA = api.m.a;
					const heldB = api.m.b;
					rmSync(path.join(root, "d1/d2/g.mjs"));
					const reloading = withReload === null ? Promise.resolve() : api.slothlet.api.reload("d1.d2.f");
					for (let turn = 0; turn < (withReload ?? 0); turn++) await new Promise((resolve) => setImmediate(resolve));
					await Promise.all([api.slothlet.api.add("m", second, { id: "m2" }), reloading]);
					const answers = async (held) =>
						Promise.resolve()
							.then(() => held())
							.then(
								() => true,
								() => false
							);
					return { a: await answers(heldA), b: await answers(heldB) };
				} finally {
					rmSync(first, { recursive: true, force: true });
					rmSync(second, { recursive: true, force: true });
				}
			}

			it.each([0, 1, 2, 4])(
				"takes off no more of the other module's replaced members than the add alone does, the add starting %i turns after the reload",
				async (turns) => {
					const alone = await replaceAdd(null);
					await api.shutdown();
					api = null;
					const together = await replaceAdd(turns);
					expect(together).toEqual(alone);
				}
			);
		});
	});
}
