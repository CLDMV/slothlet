/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-reload-keeps-folder-delete.test.vitest.mjs
 *	@Date: 2026-12-10T23:43:02-08:00 (1796974982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T05:10:00-08:00 (1797081000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder member deleted at runtime stays deleted across a reload (#1292), as a deletion of a plain
 * object's member does.
 * @description
 * docs/RELOAD.md: a deletion is a write and stays deleted across a reload. In eager mode a subfolder member deleted
 * through the api (`delete api.holder.deep.inner`) is undone by a reload of the folder above it — `inner` is listed
 * again. A plain object keeps a deleted member deleted, so a reload answers the same: it puts back what the module
 * builds, and a member deleted at runtime is not one of them. On `next` before the fix the eager rows fail: the
 * build's own write of the folder's slot was noted as a runtime change made over an absent member, so the deletion
 * read as the member back at its built state. A write made while another mount is still building is the tree's own
 * change too, and stays across both reloads.
 * @module tests/vitests/suites/api-manager/api-manager-reload-keeps-folder-delete
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "agents", "lane1-1292", "reload-keeps-folder-delete");
const BASE = path.join(ROOT, "api");
const SLOW = path.join(ROOT, "slow");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "holder", "deep", "inner"), { recursive: true });
	writeFileSync(path.join(BASE, "holder", "holder.mjs"), "export function top() {\n\treturn 'top';\n}\n");
	writeFileSync(path.join(BASE, "holder", "deep", "deep.mjs"), "export function read() {\n\treturn 'read';\n}\n");
	writeFileSync(path.join(BASE, "holder", "deep", "inner", "leaf.mjs"), "export const x = 1;\n");
	// A mount whose file holds its build open: the build stays under way while the rows write to the tree.
	mkdirSync(SLOW, { recursive: true });
	writeFileSync(path.join(SLOW, "slow.mjs"), "await new Promise((resolve) => setTimeout(resolve, 200));\nexport const ready = true;\n");
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];
const matrix = MODES.flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));

const instances = [];
afterEach(async () => {
	while (instances.length) await instances.pop().shutdown();
});

/**
 * Build the instance and remember it for the teardown.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @returns {Promise<object>} The api.
 */
async function build(mode, runtime) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true });
	instances.push(api);
	return api;
}

describe("Api manager > a folder member deleted at runtime stays deleted across a reload (#1292)", () => {
	it("answers as a plain object does", () => {
		const plain = { holder: { deep: { inner: { x: 1 } }, top() {} } };
		delete plain.holder.deep.inner;
		expect("inner" in plain.holder.deep).toBe(false);
		// A reload rebuilds the same folder; nothing brings a deleted member of a plain object back.
		expect("inner" in plain.holder.deep).toBe(false);
	});

	it.each(matrix)(
		"a deleted subfolder member stays deleted across a reload of the folder above it and a full reload ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const api = await build(mode, runtime);
			// The folder the rows delete from is loaded first, as a consumer reads it: a lazy node answers once it loads,
			// and eager answers at once.
			await api.holder.deep;
			expect("inner" in api.holder.deep).toBe(true);
			delete api.holder.deep.inner;
			expect("inner" in api.holder.deep).toBe(false);
			await api.slothlet.api.reload("holder");
			// The reload resets a lazy folder; the rows read it back as a consumer does before asking for the member.
			await api.holder.deep;
			expect("inner" in api.holder.deep).toBe(false);
			await api.slothlet.reload();
			await api.holder.deep;
			expect("inner" in api.holder.deep).toBe(false);
		}
	);

	it.each(matrix)("a member the deleted folder held is not listed after either reload ($mode/$runtime)", async ({ mode, runtime }) => {
		const api = await build(mode, runtime);
		await api.holder.deep;
		delete api.holder.deep.inner;
		await api.slothlet.api.reload("holder");
		await api.holder.deep;
		const listed = Object.keys(api.holder.deep);
		expect(listed.includes("inner")).toBe(false);
		expect(listed.includes("read")).toBe(true);
		await api.slothlet.reload();
		await api.holder.deep;
		const listedAgain = Object.keys(api.holder.deep);
		expect(listedAgain.includes("inner")).toBe(false);
		expect(listedAgain.includes("read")).toBe(true);
	});

	it.each(matrix)(
		"a write made while another mount is building stays across a reload, as a plain object keeps it ($mode/$runtime)",
		async ({ mode, runtime }) => {
			const plain = { holder: { deep: { inner: { x: 1 }, read() {} } } };
			plain.holder.deep.added = 7;
			delete plain.holder.deep.inner;
			const api = await build(mode, runtime);
			await api.holder.deep;
			const mounting = api.slothlet.api.add("slow", SLOW, { id: "slow" });
			// The mount's file is still awaiting: its build is under way when the writes land.
			await new Promise((resolve) => setTimeout(resolve, 50));
			api.holder.deep.added = 7;
			delete api.holder.deep.inner;
			await mounting;
			await api.slothlet.api.reload("holder");
			await api.holder.deep;
			expect(api.holder.deep.added).toBe(plain.holder.deep.added);
			expect("inner" in api.holder.deep).toBe("inner" in plain.holder.deep);
			await api.slothlet.reload();
			await api.holder.deep;
			expect(api.holder.deep.added).toBe(plain.holder.deep.added);
			expect("inner" in api.holder.deep).toBe("inner" in plain.holder.deep);
		}
	);
});
