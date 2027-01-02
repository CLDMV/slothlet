/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/reload-partial-keeps-ancestors.test.vitest.mjs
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
 * @fileoverview A partial reload keeps the folders above it and their kept writes (#1449).
 *
 * @description
 * `reload("d1.d2")` rebuilds `d1.d2` and what sits below it. The folders above it (`d1`) and beside
 * it (`d1.sib`) are not reloaded, so a reference kept to either one afterwards is still the node
 * `api` serves, a runtime write on it is still there, and a kept leaf below the reloaded folder
 * keeps working and runs the new code. Eager mode is the reference; lazy mode must give the same
 * answers. Both a tree in the root module and one added with `api.add` at `m` are covered, and so is
 * a deny rule on a `d1.sib` member, which must still refuse through a reference kept across the reload.
 *
 * A reload by path rebuilds what a normal load of that path builds: only `d1/d2/*` is read again, so a
 * changed `d1/top.mjs` or `d1/sib/s.mjs` keeps answering with the code it was loaded with.
 *
 * @module tests/vitests/suites/api-manager/reload-partial-keeps-ancestors
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { cpSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const FIXTURE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_reload_partial_keeps_ancestors");

/** Where the `d1` tree sits: in the root module, or added at `m`. */
const SHAPES = [
	{ name: "root module", at: "", reload: "d1.d2", prefix: "" },
	{ name: "api.add mount at m", at: "m", reload: "m.d1.d2", prefix: "m." }
];

// One config per mode x runtime; the hook setting is not what this is about.
const seen = new Set();
const CONFIGS = getMatrixConfigs().filter(({ config }) => {
	const key = `${config.mode}/${config.runtime}`;
	if (seen.has(key)) return false;
	seen.add(key);
	return true;
});

/**
 * Rewrite a file under the `d1` tree on disk.
 * @param {string} root - Scratch root.
 * @param {string} dir - Folder under it holding the `d1` tree (`base` or `tree`).
 * @param {string} rel - File path under `d1`.
 * @param {string} name - Exported function name.
 * @param {string} value - Value the function returns.
 * @returns {void}
 */
function rewrite(root, dir, rel, name, value) {
	writeFileSync(path.join(root, dir, "d1", rel), `export function ${name}() {\n\treturn "${value}";\n}\n`);
}

/**
 * Write the reloaded leaf with a new value.
 * @param {string} root - Scratch root.
 * @param {string} dir - Folder under it holding the `d1` tree (`base` or `tree`).
 * @param {string} value - Value `run()` returns.
 * @returns {void}
 */
function writeLeaf(root, dir, value) {
	const file = path.join(root, dir, "d1", "d2", "leaf.mjs");
	writeFileSync(file, `export function run() {\n\treturn "${value}";\n}\n`);
}

for (const { config, name } of CONFIGS) {
	for (const shape of SHAPES) {
		describe(`partial reload keeps ancestors (#1449) - ${shape.name} - ${name}`, () => {
			let api = null;
			let root = null;

			afterEach(async () => {
				if (api) await api.shutdown();
				api = null;
				if (root) rmSync(root, { recursive: true, force: true });
				root = null;
			});

			/**
			 * Build the scratch tree and the instance.
			 * @param {object} [extra] - Extra slothlet options.
			 * @returns {Promise<object>} The tree's container (`api`, or `api.m`).
			 */
			async function setup(extra = {}) {
				root = makeTestTmpDirSync("reload-partial-keeps-ancestors");
				cpSync(path.join(FIXTURE, "base"), path.join(root, "base"), { recursive: true });
				cpSync(path.join(FIXTURE, "tree"), path.join(root, "tree"), { recursive: true });
				if (shape.at === "") cpSync(path.join(root, "tree"), path.join(root, "base"), { recursive: true });
				const apiConfig = { ...config.api, mutations: { add: true, remove: true, reload: true } };
				api = await slothlet({ ...config, base: path.join(root, "base"), silent: true, api: apiConfig, ...extra });
				if (shape.at !== "") await api.slothlet.api.add(shape.at, path.join(root, "tree"), { id: "tree-mod" });
				return shape.at === "" ? api : api[shape.at];
			}

			/**
			 * Load every node a consumer could keep, then return the kept references.
			 * @param {object} host - Container holding `d1`.
			 * @returns {Promise<object>} Kept references.
			 */
			async function keep(host) {
				// Loaded first: a lazy node that has not loaded is a stand-in, which the node is not `===` to once it loads (#811),
				// reload or none. What a consumer keeps across a reload is a reference to a node that has loaded.
				expect(await host.d1.d2.leaf.run()).toBe("v1");
				expect(await host.d1.sib.s()).toBe("sib");
				expect(await host.d1.top()).toBe("top");
				const d1 = host.d1;
				const sib = host.d1.sib;
				const d2 = host.d1.d2;
				const leaf = host.d1.d2.leaf;
				return { d1, sib, d2, leaf };
			}

			it("keeps d1 and d1.sib as the same nodes", async () => {
				const host = await setup();
				const kept = await keep(host);
				writeLeaf(root, shape.at === "" ? "base" : "tree", "v2");
				await api.slothlet.api.reload(shape.reload);
				const after = shape.at === "" ? api : api[shape.at];
				expect(after.d1).toBe(kept.d1);
				expect(after.d1.sib).toBe(kept.sib);
			});

			it("keeps runtime writes on d1 and on the kept sib, through the kept refs and the fresh path", async () => {
				const host = await setup();
				const kept = await keep(host);
				host.d1.w = 2;
				host.d1.sib.extra = 3;
				writeLeaf(root, shape.at === "" ? "base" : "tree", "v2");
				await api.slothlet.api.reload(shape.reload);
				const after = shape.at === "" ? api : api[shape.at];
				expect(kept.d1.w).toBe(2);
				expect(after.d1.w).toBe(2);
				expect(kept.sib.extra).toBe(3);
				expect(after.d1.sib.extra).toBe(3);
			});

			it("a leaf kept below the reloaded folder still runs, with the new code", async () => {
				const host = await setup();
				const kept = await keep(host);
				writeLeaf(root, shape.at === "" ? "base" : "tree", "v2");
				await api.slothlet.api.reload(shape.reload);
				const after = shape.at === "" ? api : api[shape.at];
				expect(await kept.leaf.run()).toBe("v2");
				expect(await after.d1.d2.leaf.run()).toBe("v2");
			});

			it("does not read d1/top.mjs again", async () => {
				const host = await setup();
				await keep(host);
				const dir = shape.at === "" ? "base" : "tree";
				rewrite(root, dir, "top.mjs", "top", "top2");
				writeLeaf(root, dir, "v2");
				await api.slothlet.api.reload(shape.reload);
				const after = shape.at === "" ? api : api[shape.at];
				expect(await after.d1.top()).toBe("top");
				expect(await after.d1.d2.leaf.run()).toBe("v2");
			});

			it("does not read d1/sib/s.mjs again", async () => {
				const host = await setup();
				const kept = await keep(host);
				const dir = shape.at === "" ? "base" : "tree";
				rewrite(root, dir, "sib/s.mjs", "s", "sib2");
				writeLeaf(root, dir, "v2");
				await api.slothlet.api.reload(shape.reload);
				const after = shape.at === "" ? api : api[shape.at];
				expect(await after.d1.sib.s()).toBe("sib");
				expect(await kept.sib.s()).toBe("sib");
				expect(await after.d1.d2.leaf.run()).toBe("v2");
			});

			it("with permissions on, a deny on a d1.sib member still refuses through the kept ref after the reload", async () => {
				const host = await setup({
					permissions: { rules: [{ caller: "guest.**", target: `${shape.prefix}d1.sib.**`, effect: "deny" }] }
				});
				const kept = await keep(host);
				const refused = (outcome) => expect(outcome).toMatchObject({ ok: false, code: "PERMISSION_DENIED" });
				refused(await api.guest.use(kept.sib.s));
				writeLeaf(root, shape.at === "" ? "base" : "tree", "v2");
				await api.slothlet.api.reload(shape.reload);
				const after = shape.at === "" ? api : api[shape.at];
				refused(await api.guest.use(kept.sib.s));
				refused(await api.guest.use(after.d1.sib.s));
				expect(await after.d1.top()).toBe("top");
			});
		});
	}
}
