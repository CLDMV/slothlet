/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-held-node-remove.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:00:00-08:00 (1797840000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference held across a lazy reload keeps answering what eager mode answers when its owner is removed, and is the node a read
 * after the reload gives whichever is awaited first (#1446).
 *
 * @description
 * A value member held before a reload of its folder (`box`) reads the reloaded file's value after the file's own node is removed, in every layout the
 * member can sit in, as eager mode answers. A node held after it loaded is the node a read after the reload gives, whether the held reference or the
 * read is awaited first.
 *
 * @module tests/vitests/suites/lazy/reload-held-node-remove
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 120000 });

/**
 * A file of one function, with a `box` member when asked.
 * @param {string} tag - What the file answers.
 * @param {boolean} box - Whether the file exports `box`.
 * @returns {string} The source.
 */
function source(tag, box) {
	return `export function f() {\n\treturn "${tag}";\n}\n${box ? `export const box = { mark: "${tag}" };\n` : ""}`;
}

/** The layouts a member can sit in, by the folder its file lives in and the files beside it. */
const LAYOUTS = {
	sole: { segments: ["ns", "a"], files: { "ns/a.mjs": "a" } },
	multi: { segments: ["ns", "a"], files: { "ns/a.mjs": "a", "ns/b.mjs": null } },
	filesub: { segments: ["ns", "a"], files: { "ns/a.mjs": "a", "ns/sub/c.mjs": null } },
	nested: { segments: ["ns", "d", "a"], files: { "ns/d/a.mjs": "a", "ns/d/b.mjs": null } },
	nestedmulti: { segments: ["ns", "d", "a"], files: { "ns/d/a.mjs": "a", "ns/d/b.mjs": null, "ns/e.mjs": null } },
	selfnamed: { segments: ["ns", "a"], files: { "ns/a/a.mjs": "a" } }
};

/**
 * Write a layout's files: the tracked file with `tag`, the others as they were.
 * @param {string} root - The tree's root.
 * @param {object} layout - The layout.
 * @param {string} tag - What the tracked file answers.
 * @returns {void}
 */
function writeLayout(root, layout, tag) {
	for (const [rel, own] of Object.entries(layout.files)) {
		mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
		writeFileSync(path.join(root, rel), source(own === null ? "other" : tag, own !== null));
	}
}

/**
 * Walk a path down the api, awaiting each level so the next is read once it has loaded.
 * @param {object} api - The api.
 * @param {string[]} segments - The path.
 * @returns {Promise<object>} The node at the path.
 */
async function reach(api, segments) {
	let node = api;
	for (const segment of segments) {
		node = node[segment];
		await node;
	}
	return node;
}

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => [false, true].map((permissions) => ({ mode, runtime, permissions })))
);

describe.each(CONFIGS)("a held value member after its owner is removed ($mode, $runtime, permissions $permissions)", (config) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it.each(Object.keys(LAYOUTS))("%s: the held member reads the reloaded file's value, as eager answers", async (name) => {
		const layout = LAYOUTS[name];
		root = makeTestTmpDirSync("reload-held-node-remove");
		writeLayout(root, layout, "v1");
		api = await slothlet({
			base: root,
			mode: config.mode,
			runtime: config.runtime,
			silent: true,
			...(config.permissions ? { permissions: { policy: "allow", rules: [] } } : {})
		});
		const owner = await reach(api, layout.segments);
		const held = await owner.box;
		expect(held.mark).toBe("v1");

		writeLayout(root, layout, "v2");
		await api.slothlet.api.reload("ns");
		await api.slothlet.api.remove("ns.a");
		expect(await held.mark).toBe("v2");
	});
});

describe.each(["async", "live"])("a node held after it loaded is the node a read after a reload gives - lazy %s", (runtime) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it.each(["sole", "selfnamed"])("%s: the read is the held node, whichever is awaited first", async (name) => {
		const layout = LAYOUTS[name];
		root = makeTestTmpDirSync("reload-held-node-remove");
		writeLayout(root, layout, "v1");
		api = await slothlet({ base: root, mode: "lazy", runtime, silent: true });
		await api.ns;
		const held = api.ns.a;
		await held;

		writeLayout(root, layout, "v2");
		await api.slothlet.api.reload("ns");
		const read = api.ns.a;
		await read;
		expect(read).toBe(held);
	});
});
