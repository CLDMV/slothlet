/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/typegen/typegen-merged-member.test.vitest.mjs
 *	@Date: 2026-11-29T23:38:48-08:00 (1796024328)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:55:44-08:00 (1796025344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Types for a callable folder with a member from another file of the folder.
 *
 * @description
 * A folder whose own file exports a default function is that function, with the folder's other files merged onto it as
 * members. Its type is the function's, intersected with the members its own export does not describe: one from another
 * file is added, typed from that file's export.
 * @module tests/vitests/suites/typegen/typegen-merged-member
 */

import path from "node:path";
import { rm } from "node:fs/promises";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { generate } from "@cldmv/slothlet/typegen";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURE = path.resolve("api_tests/api_test_typegen_merged_member");
const roots = [];

afterAll(async () => {
	await Promise.allSettled(roots.map((root) => rm(root, { recursive: true, force: true })));
});

describe("typegen > a callable folder with a member from another file", () => {
	it("runs as the folder's function with the other file's member on it", async () => {
		const api = await slothlet({ base: FIXTURE, mode: "eager", silent: true });
		try {
			expect(api.tool("x")).toBe("tool:x");
			expect(api.tool.extra()).toBe("1");
		} finally {
			await api.shutdown();
		}
	});

	it("types it as the function intersected with the member, typed from its own file", async () => {
		const tmp = await makeTestTmpDir("typegen-merged-member");
		roots.push(tmp);
		const output = path.join(tmp, "types", "api.d.mts");
		const { content } = await generate({ base: FIXTURE, output, name: "MergedApi" });
		const spec = (file) => JSON.stringify(path.relative(path.dirname(output), path.join(FIXTURE, file)).split(path.sep).join("/"));
		expect(content).toContain(`tool: typeof import(${spec("tool/tool.mjs")})["default"] & {`);
		expect(content).toContain(`extra: typeof import(${spec("tool/extra.mjs")})["extra"];`);
	});
});
