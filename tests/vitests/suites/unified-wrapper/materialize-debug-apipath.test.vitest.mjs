/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/materialize-debug-apipath.test.vitest.mjs
 *	@Date: 2026-11-28T14:00:00-08:00 (1795903200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:44-08:00 (1798825664)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The wrapper's debug lines in unified-wrapper/materialize.mjs name the node's api path.
 *
 * @description
 * With `debug.wrapper` on, loading the lazy `string` node logs "___materialize start" for it, and the child-path
 * check logged while building that node's children carries the node's api path. Both read the path off the
 * wrapper's internal record; reading `this.apiPath` (a member lookup on the wrapper, which has no such member) made
 * the first line never fire and the second log `undefined`.
 *
 * @module tests/vitests/suites/unified-wrapper/materialize-debug-apipath
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { writeModule } from "../../setup/write-module.mjs";

/** Unique fixture root under the project tmp folder. @returns {string} */
function makeRoot() {
	return resolve("tmp", `slothlet-materialize-debug-${Date.now()}-${Math.random().toString(36).slice(2)}`);
}

/** Write a fixture file, creating parent dirs. @param {string} filePath @param {string} code @returns {Promise<void>} */

describe("materialize: debug.wrapper lines name the node's api path", () => {
	let root;
	let api;
	let logSpy;

	beforeEach(async () => {
		root = makeRoot();
		// In a folder of its own, so the node loads on first read rather than with the tree.
		await writeModule(
			join(root, "string", "string.mjs"),
			"export const v = { a: 1 };\nexport function up(s) { return s.toUpperCase(); }\n"
		);
		await writeModule(join(root, "other.mjs"), "export const w = 1;\n");
		logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
		logSpy.mockRestore();
		await rm(root, { recursive: true, force: true });
	});

	it("loading the lazy string node logs its materialize start", async () => {
		api = await slothlet({ base: root, mode: "lazy", debug: { wrapper: true }, silent: true });
		expect(await api.string.up("x")).toBe("X");

		const lines = logSpy.mock.calls.map((call) => String(call[0]));
		expect(lines.some((line) => line === "[DEBUG:WRAPPER] ___materialize start")).toBe(true);
	});

	it("the child-path check carries the parent node's api path", async () => {
		api = await slothlet({ base: root, mode: "lazy", debug: { wrapper: true }, silent: true });
		expect(await api.string.v.a).toBe(1);

		const contexts = logSpy.mock.calls
			.filter((call) => String(call[0]) === "[DEBUG:WRAPPER] Context:" && call[1] && "has_impl" in call[1] && "propKey" in call[1])
			.map((call) => call[1]);
		expect(contexts.length).toBeGreaterThan(0);
		for (const context of contexts) expect(typeof context.apiPath).toBe("string");
		expect(contexts.some((context) => context.apiPath === "string" && context.propKey === "v")).toBe(true);
	});
});
