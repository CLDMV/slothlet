/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-held-node-records.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T19:48:26-08:00 (1798256906)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference held across a lazy reload and the records behind it (#1446, #1693).
 *
 * @description
 * A reference held to a member the new file drops, and the file's later version that gives it back, leaves the member's
 * ownership record as plain data again, as eager mode's reload does. A node reloaded by its path and then by its folder
 * stays the node a read gives, and awaiting it settles.
 *
 * @module tests/vitests/suites/lazy/reload-held-node-records
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 120000 });

const RUNTIMES = ["async", "live"];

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
	sole: { segments: ["ns", "a"], folder: "ns", files: { "ns/a.mjs": "a" } },
	multi: { segments: ["ns", "a"], folder: "ns", files: { "ns/a.mjs": "a", "ns/b.mjs": null } },
	filesub: { segments: ["ns", "a"], folder: "ns", files: { "ns/a.mjs": "a", "ns/sub/c.mjs": null } },
	nested: { segments: ["ns", "d", "a"], folder: "ns", files: { "ns/d/a.mjs": "a", "ns/d/b.mjs": null } }
};

/**
 * Write a layout's files: the tracked file with `tag`, the others as they were.
 * @param {string} root - The tree's root.
 * @param {object} layout - The layout.
 * @param {string} tag - What the tracked file answers.
 * @param {boolean} box - Whether the tracked file exports `box`.
 * @returns {void}
 */
function writeLayout(root, layout, tag, box) {
	for (const [rel, own] of Object.entries(layout.files)) {
		mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
		writeFileSync(path.join(root, rel), source(own === null ? "other" : tag, own === null ? false : box));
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

describe.each(RUNTIMES)("a reference held to a member a reload drops and a later reload gives back (#1446) - lazy %s", (runtime) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it.each(Object.keys(LAYOUTS))("%s: the member's record is plain data again and answers the node the tree holds", async (name) => {
		const layout = LAYOUTS[name];
		root = makeTestTmpDirSync("reload-held-node-records");
		writeLayout(root, layout, "v1", true);
		api = await slothlet({ base: root, mode: "lazy", runtime, silent: true });
		const owner = await reach(api, layout.segments);
		const held = await owner.box;
		expect(held.mark).toBe("v1");

		writeLayout(root, layout, "v2", false);
		await api.slothlet.api.reload(layout.folder);
		const v2 = await reach(api, layout.segments);
		// The reference held to the dropped member reads as a removed one does.
		expect(await held.mark).toBeUndefined();
		expect(await v2.box).toBeUndefined();

		writeLayout(root, layout, "v3", true);
		await api.slothlet.api.reload(layout.folder);
		const v3 = await reach(api, layout.segments);
		expect(await v3.box.mark).toBe("v3");

		const boxPath = [...layout.segments, "box"].join(".");
		const stack = resolveWrapper(api.ns).____slothlet.handlers.ownership.pathToModule.get(boxPath) ?? [];
		expect(stack.length).toBeGreaterThan(0);
		for (const entry of stack) {
			// A parked record holds its value through an accessor; the plain record holds it as data.
			expect(Object.getOwnPropertyDescriptor(entry, "value").get, `the record at ${boxPath} is parked`).toBeUndefined();
		}
		expect(resolveWrapper(stack[stack.length - 1].value)).toBe(resolveWrapper(v3.box));
	});

	it("a node reloaded by its path and then by its folder is the node a read gives, and awaiting it settles", async () => {
		root = makeTestTmpDirSync("reload-held-node-records");
		writeLayout(root, LAYOUTS.multi, "v1", true);
		const script = `
import slothlet from "@cldmv/slothlet";
const api = await slothlet({ base: ${JSON.stringify(root)}, mode: "lazy", runtime: ${JSON.stringify(runtime)}, silent: true });
const node = await api.ns.a;
await api.slothlet.api.reload("ns.a");
if ((await node.f()) !== "v1") throw new Error("path reload");
await api.slothlet.api.reload("ns");
await node;
await api.ns;
await api.ns.a;
if (node !== api.ns.a) throw new Error("node is not the node a read gives");
if ((await node.f()) !== "v1") throw new Error("after the folder reload");
await api.shutdown();
process.stdout.write("settled");
process.exit(0);
`;
		const run = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
			cwd: process.cwd(),
			encoding: "utf8",
			timeout: 60_000
		});
		expect(run.stderr).toBe("");
		expect(run.stdout).toBe("settled");
	});
});

describe.each(RUNTIMES)(
	"a removal keeps what a held member answers and a self-named folder keeps its own module's exports (#1446) - lazy %s",
	(runtime) => {
		let api = null;
		let root = null;

		afterEach(async () => {
			if (api) await api.shutdown();
			api = null;
			if (root) rmSync(root, { recursive: true, force: true });
			root = null;
		});

		it("a reference held to a loaded folder's file is the node a read gives after a reload of the folder, without awaiting the held one first", async () => {
			root = makeTestTmpDirSync("reload-held-node-records");
			writeLayout(root, LAYOUTS.multi, "v1", false);
			api = await slothlet({ base: root, mode: "lazy", runtime, silent: true });
			const held = await reach(api, LAYOUTS.multi.segments);
			expect(await held.f()).toBe("v1");
			await api.slothlet.api.reload(LAYOUTS.multi.folder);
			const read = api.ns.a;
			await read;
			expect(await api.ns.a).toBe(held);
		});
	}
);
