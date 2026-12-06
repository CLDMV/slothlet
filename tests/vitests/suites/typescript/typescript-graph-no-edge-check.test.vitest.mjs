/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/typescript/typescript-graph-no-edge-check.test.vitest.mjs
 *	@Date: 2026-11-29T22:46:17-08:00 (1796021177)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:03:50-08:00 (1796022230)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview writeTransformedToCache following a relative TypeScript import with no edge check supplied.
 *
 * @description
 * The edge check is optional: with a transform but no check, every relative `.ts`/`.mts` import of the graph is
 * followed and compiled into the cache, and none is refused.
 * @module tests/vitests/suites/typescript/typescript-graph-no-edge-check
 */

import path from "node:path";
import { readFile, rm, writeFile } from "node:fs/promises";
import { describe, it, expect, afterAll } from "vitest";
import { writeTransformedToCache } from "#processors/typescript";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

describe("writeTransformedToCache — transform without an edge check", () => {
	/** @type {string[]} */
	const dirs = [];

	afterAll(async () => {
		await Promise.allSettled(dirs.map((d) => rm(d, { recursive: true, force: true })));
	});

	it("follows a relative .mts import and writes both files to the cache", async () => {
		const root = await makeTestTmpDir("wttc-noedge");
		dirs.push(root);
		const sibling = path.join(root, "sibling.mts");
		await writeFile(sibling, "export const s = 'sibling';\n", "utf8");
		const entry = path.join(root, "entry.mts");
		const transformed = [];
		const transform = async (file) => {
			transformed.push(file);
			return readFile(file, "utf8");
		};

		const { url, cacheDir } = await writeTransformedToCache(
			entry,
			`import { s } from "./sibling.mts";\nexport const e = s;\n`,
			`wttc-noedge-${process.pid}`,
			transform
		);
		dirs.push(cacheDir);

		expect(transformed).toEqual([sibling]);
		const written = await readFile(new URL(url), "utf8");
		// The import now points into the cache, not at the source file.
		expect(written).not.toContain(sibling);
		const mod = await import(url);
		expect(mod.e).toBe("sibling");
	});
});
