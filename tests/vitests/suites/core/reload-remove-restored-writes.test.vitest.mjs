/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-remove-restored-writes.test.vitest.mjs
 *	@Date: 2026-12-19T17:36:57-08:00 (1797730617)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:37:03-08:00 (1797730623)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write made on a module's node stays through the removal of a module that replaced the node, and
 * through a reload after that removal (#1446, #1449).
 *
 * @description
 * Module `m1` brings a function onto `tree.first.cns`, where the base folder has a node with a function and a member
 * `y`, with a `merge-replace` add, and code writes `x` onto `m1`'s node. Module `m2` then brings another function onto
 * the same member the same way, which replaces the node and the write with it. Removing `m2` puts `m1`'s node back as it
 * was, with the write: `x` is 1 and can be written again, as any member code wrote. A reload after that (a full one, one
 * that keeps the instance ID, one by path and one by `m1`'s ID) keeps the write, as it keeps every write made on a node
 * that stands. Removing `m1` while `m2` stands leaves `m2`'s node as it is: `m2` replaced the base folder's node, so the
 * base member `y` does not come back onto it, with or without a reload.
 *
 * A `merge-replace` add that fails while it loads its module records nothing, and a later add under the same module ID
 * at the same path records nothing of what the failed one noted at the members it was bringing.
 *
 * Fixture (written at run time): `api/tree/first/cns/cns.mjs`, a default function answering "cns" and a named export
 * `y` answering "cy", `api/tree/first/deep.mjs`, another member of `tree.first`, and `bad/bad.mjs`, a file that throws
 * when it loads.
 *
 * @module tests/vitests/suites/core/reload-remove-restored-writes
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;
let bad = null;

beforeAll(() => {
	root = makeTestTmpDirSync("reload-remove-restored-writes");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
	writeFileSync(
		path.join(base, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
	bad = path.join(root, "bad");
	mkdirSync(bad, { recursive: true });
	writeFileSync(path.join(bad, "bad.mjs"), 'throw new Error("bad");\n');
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/**
 * The reloads the rows make after the steps.
 * @type {Array<[string, (api: object) => Promise<unknown>]>}
 */
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a full reload that keeps the instance ID", (api) => api.slothlet.reload({ instance: "keep" })],
	["a reload by path", (api) => api.slothlet.api.reload("tree.first")],
	["a reload by the restored module's ID", (api) => api.slothlet.api.reload("m1")]
];

for (const { config, name } of getMatrixConfigs()) {
	describe(`a write on a node a removal puts back, and a reload after it (#1446, #1449) - ${name}`, () => {
		/**
		 * Make an instance on the fixture with `cns` loaded, add `m1` over it, write `x` onto `m1`'s node, and add `m2`
		 * over that.
		 * @returns {Promise<object>} The api.
		 */
		async function build() {
			const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
			await api.tree;
			await api.tree.first;
			await api.tree.first.cns;
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "f1" } }, { id: "m1", collision: { mode: "merge-replace" } });
			await api.tree.first.cns;
			api.tree.first.cns.x = 1;
			await api.slothlet.api.add("tree.first", { exports: { cns: () => "f2" } }, { id: "m2", collision: { mode: "merge-replace" } });
			return api;
		}

		/**
		 * What `api.tree.first.cns` reads as: what calling it answers, its written `x`, and what its `y` answers.
		 * @param {object} api - The api.
		 * @returns {Promise<object>} The reading.
		 */
		async function read(api) {
			await api.tree;
			await api.tree.first;
			await api.tree.first.cns;
			const node = api.tree.first.cns;
			return { node: node(), x: node.x, y: typeof node.y === "function" ? node.y() : "absent" };
		}

		it("puts the write back with the node when the module that replaced it is removed", async () => {
			const api = await build();
			try {
				await api.slothlet.api.remove("m2");
				expect(await read(api)).toEqual({ node: "f1", x: 1, y: "absent" });
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("lets code write the put-back member again", async () => {
			const api = await build();
			try {
				await api.slothlet.api.remove("m2");
				api.tree.first.cns.x = 2;
				expect(await read(api)).toEqual({ node: "f1", x: 2, y: "absent" });
			} finally {
				await api.slothlet.shutdown();
			}
		});

		for (const [label, reload] of RELOADS) {
			it(`keeps the put-back write through ${label}`, async () => {
				const api = await build();
				try {
					await api.slothlet.api.remove("m2");
					await reload(api);
					expect(await read(api)).toEqual({ node: "f1", x: 1, y: "absent" });
				} finally {
					await api.slothlet.shutdown();
				}
			});

			it(`keeps a write made on the put-back node through ${label}`, async () => {
				const api = await build();
				try {
					await api.slothlet.api.remove("m2");
					api.tree.first.cns.x = 2;
					await reload(api);
					expect(await read(api)).toEqual({ node: "f1", x: 2, y: "absent" });
				} finally {
					await api.slothlet.shutdown();
				}
			});
		}

		it("leaves the node of the module that stands as it is when the module below it is removed", async () => {
			const api = await build();
			try {
				await api.slothlet.api.remove("m1");
				expect(await read(api)).toEqual({ node: "f2", x: undefined, y: "absent" });
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("leaves the node of the module that stands as it is when the module below it is removed, through a full reload", async () => {
			const api = await build();
			try {
				await api.slothlet.api.remove("m1");
				await api.slothlet.reload();
				expect(await read(api)).toEqual({ node: "f2", x: undefined, y: "absent" });
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});
}

for (const { config, name } of getMatrixConfigs()) {
	describe(`a merge-replace add that fails, and a later add under its module ID (#1446) - ${name}`, () => {
		it("records nothing the failed add noted on the later add's history entry", async () => {
			const api = await slothlet({ ...config, base, silent: true, api: { collision: { override: true } } });
			try {
				await api.tree;
				await expect(api.slothlet.api.add("tree.first", bad, { id: "m3", collision: { mode: "merge-replace" } })).rejects.toMatchObject({
					code: "MODULE_IMPORT_FAILED"
				});
				await api.slothlet.api.add("tree.first", { exports: { other: () => "other" } }, { id: "m3" });
				const history = resolveWrapper(api.tree).____slothlet.handlers.apiManager.state.operationHistory;
				const added = history[history.length - 1];
				expect(added.moduleID).toBe("m3");
				expect(added.brought ?? null).toBeNull();
				expect(api.tree.first.other()).toBe("other");
			} finally {
				await api.slothlet.shutdown();
			}
		});
	});
}
