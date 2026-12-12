/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/build/dist-headers.test.vitest.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:34:38-08:00 (1796546078)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #752 — every built dist file carries the Apache-2.0 header with the
 * package's version watermark above it.
 *
 * @description
 * `build:prepend-license` prepends, on every `.mjs` file in `dist/`, a one-line
 * version watermark (`/*! @cldmv/slothlet v<version> | Apache-2.0`, from
 * package.json at build time) above the Apache license block. This suite walks the
 * built `dist/` and asserts both on every file, and that the stamped version is the
 * package.json version. The JSON language packs are exempt: a `/*!` comment would
 * make them invalid JSON. Skipped when `dist/` is absent (an ordinary source run).
 *
 * @module tests/vitests/suites/build/dist-headers
 */

import { describe, it, expect } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../../../..");
const distDir = path.join(projectRoot, "dist");

const { name: pkgName, version: pkgVersion } = JSON.parse(await readFile(path.join(projectRoot, "package.json"), "utf8"));
const WATERMARK_PREFIX = `/*! ${pkgName} v`;
const APACHE_MARKER = "Licensed under the Apache License, Version 2.0";

/**
 * Recursively collect every file path under a directory.
 * @param {string} dir - Root directory to walk.
 * @returns {Promise<string[]>} Absolute paths of every file found.
 */
async function collectFiles(dir) {
	const results = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) results.push(...(await collectFiles(full)));
		else results.push(full);
	}
	return results;
}

// Collected at the top level: a describe callback runs even when the suite is skipped, so
// the walk is guarded on dist/ existing here — an ordinary source run has no dist/.
const distFiles = existsSync(distDir) ? await collectFiles(distDir) : [];
const mjsFiles = distFiles.filter((file) => file.endsWith(".mjs"));
const jsonFiles = distFiles.filter((file) => file.endsWith(".json"));

describe.skipIf(!existsSync(distDir))("dist/ file headers (#752)", () => {

	it("finds the built dist files", () => {
		expect(mjsFiles.length).toBeGreaterThan(0);
	});

	it.each(mjsFiles)("watermark and Apache header on %s", async (file) => {
		const content = await readFile(file, "utf8");
		const watermarkEnd = content.indexOf("*/");
		expect(watermarkEnd).toBeGreaterThan(0);
		const watermark = content.slice(0, watermarkEnd + 2);
		expect(watermark).toBe(`${WATERMARK_PREFIX}${pkgVersion} | Apache-2.0 */`);
		expect(content).toContain(APACHE_MARKER);
		// The watermark sits above the Apache block, not inside it.
		expect(content.indexOf(APACHE_MARKER)).toBeGreaterThan(watermarkEnd);
	});

	it.each(jsonFiles)("stays valid JSON without a watermark: %s", async (file) => {
		const content = await readFile(file, "utf8");
		expect(() => JSON.parse(content)).not.toThrow();
		expect(content).not.toContain("/*! ");
	});
});
