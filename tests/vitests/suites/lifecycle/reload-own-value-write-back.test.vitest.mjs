/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-own-value-write-back.test.vitest.mjs
 *	@Date: 2026-12-27T20:04:54-08:00 (1798430694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:04:54-08:00 (1798430694)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writing a member's own object back onto the api is no change: a reload gives what the file exports. A
 * host write of another value is a change, and the reload keeps it.
 * @module tests/vitests/suites/lifecycle/reload-own-value-write-back
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const PLACES = [
	{
		place: "a root member",
		file: "b.mjs",
		read: (api) => api.b,
		writeBack: (api) => {
			const own = api.b;
			api.b = own;
		},
		write: (api) => (api.b = 5),
		path: "b"
	},
	{
		place: "a nested member",
		file: "ns/b.mjs",
		read: (api) => api.ns.b,
		writeBack: (api) => {
			const own = api.ns.b;
			api.ns.b = own;
		},
		write: (api) => (api.ns.b = 5),
		path: "ns.b"
	}
];
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a reload by path", (api, apiPath) => api.slothlet.api.reload(apiPath)]
];
const CASES = PLACES.flatMap((entry) => RELOADS.map(([kind, reload]) => ({ ...entry, kind, reload })));

describe.each(CONFIGS)("a value written back before a reload ($mode, $runtime)", (config) => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	/**
	 * Load the file.
	 * @param {string} name - The file, relative to the base.
	 * @param {string} source - What it holds.
	 * @returns {Promise<string>} The file's path.
	 */
	async function boot(name, source) {
		root = makeTestTmpDirSync("reload-own-value-write-back");
		const file = path.join(root, name);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, source);
		writeFileSync(path.join(path.dirname(file), "other.mjs"), "export const o = 1;\n");
		api = await slothlet({ base: root, ...config, silent: true });
		await api.other;
		await api.ns?.other;
		return file;
	}

	it.each(CASES)("$place written back with its own object follows the file on $kind", async (entry) => {
		const file = await boot(entry.file, "export default { x: 1 };\n");
		await entry.read(api);
		entry.writeBack(api);
		writeFileSync(file, "export default { x: 7 };\n");
		await entry.reload(api, entry.path);
		await api.ns?.other;
		await entry.read(api);
		expect(entry.read(api).x).toBe(7);
	});

	it.each(CASES)("$place the host gave another value keeps it on $kind", async (entry) => {
		const file = await boot(entry.file, "export const b = 1;\n");
		await entry.read(api);
		entry.write(api);
		writeFileSync(file, "export const b = 7;\n");
		await entry.reload(api, entry.path);
		await api.ns?.other;
		expect(await entry.read(api)).toBe(5);
	});
});
