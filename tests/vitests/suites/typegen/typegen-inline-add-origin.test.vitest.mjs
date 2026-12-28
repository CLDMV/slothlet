/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/typegen/typegen-inline-add-origin.test.vitest.mjs
 *	@Date: 2026-12-22T16:56:34-08:00 (1797987394)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:05:54-08:00 (1798430754)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Typegen types the members of an inline add as unknown, with the note (#1951).
 *
 * @description
 * An object the host adds inline (`api.slothlet.api.add(path, { exports })`) has no file, so none of its members,
 * nested ones included, has a module origin to import from.
 */
import { describe, it, expect, afterAll } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { generateTypes as generateFromInstance } from "#processors/type-generator";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURE = path.resolve("api_tests/api_test_typegen_mixed");

const tempRoots = [];

afterAll(async () => {
	await Promise.allSettled(tempRoots.map((root) => rm(root, { recursive: true, force: true })));
});

describe("typegen of an inline add", () => {
	it("types nested members of an inline object and of a default export as unknown with the note", async () => {
		const root = await makeTestTmpDir("typegen-inline-add");
		tempRoots.push(root);
		const output = path.join(root, "inline.d.mts");
		const api = await slothlet({ base: path.join(FIXTURE, "widgets"), mode: "eager", silent: true });
		try {
			await api.slothlet.api.add("services", { exports: { now: () => Date.now(), cfg: { a: { b: 1 }, c: () => 2 } } });
			await api.slothlet.api.add("def", { exports: { default: { inner: () => 3, deep: { leaf: 4 } } } });
			const { output: content } = await generateFromInstance(api, { output, interfaceName: "InlineApi" });
			expect(content).not.toContain("synthetic:");
			expect(content).toMatch(/\/\*\* No module origin: [^\n]*\*\/\n\t\tnow: unknown;/);
			expect(content).toMatch(/No module origin: [^\n]*\*\/\n\t+c: unknown;/);
			expect(content).toMatch(/No module origin: [^\n]*\*\/\n\t+inner: unknown;/);
			expect(content).not.toMatch(/typeof import\([^)]*(services|def)/);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
