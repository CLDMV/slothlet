/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/build/build-dist.mjs
 *	@Date: 2026-03-17T00:00:00-07:00 (1773730800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T17:18:46-08:00 (1796606326)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Resilient dist build step: copies src/ contents into dist/.
 *
 * @description
 * Replaces the bare `shx cp -r src/* dist/` shell command in `build:dist` with a Node.js
 * script that:
 *   1. Guards against a missing src/ directory (which happens in CI when `ci:cleanup-src`
 *      already deleted it in a previous pipeline step, and build:ci runs again).
 *   2. Copies each top-level entry in src/ into dist/ recursively — exactly equivalent
 *      to `shx cp -r src/* dist/`.
 *
 * Compatible with Node.js >= 16.7.0 (`fs.cpSync` was introduced in 16.7.0).
 *
 * @module @cldmv/slothlet/tools/build/build-dist
 * @package
 * @internal
 */

import { cpSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../..");
const srcDir = path.join(projectRoot, "src");
const distDir = path.join(projectRoot, "dist");

/**
 * The directory to build into: the repo's own `dist/` unless `--out=<dir>` says otherwise. A scratch
 * build a test fixture makes (staging the i18n pack when the repo has no dist, #1174) passes a
 * separate location so the repo's `dist/` is never created or touched by it.
 * @returns {string} Absolute path of the directory to copy `src/` into.
 */
function outDir() {
	for (const arg of process.argv.slice(2)) {
		if (arg.startsWith("--out=")) return path.resolve(arg.slice(6));
	}
	return distDir;
}

/**
 * Copy the contents of src/ into dist/ (equivalent to `cp -r src/* dist/`), or into the directory
 * `--out=<dir>` names instead.
 * Exits cleanly when src/ does not exist — this is expected in CI after
 * ci:cleanup-src has already run and removed the source directory.
 *
 * @returns {void}
 * @example
 * node tools/build/build-dist.mjs
 * node tools/build/build-dist.mjs --out=tmp/i18n-pack-build/dist
 */
function buildDist() {
	if (!existsSync(srcDir)) {
		console.log("⚠️  src/ not found — already cleaned up, skipping copy.");
		process.exit(0);
	}

	const entries = readdirSync(srcDir);

	if (entries.length === 0) {
		console.log("⚠️  src/ is empty — nothing to copy.");
		process.exit(0);
	}

	for (const entry of entries) {
		const srcEntry = path.join(srcDir, entry);
		const destEntry = path.join(outDir(), entry);
		cpSync(srcEntry, destEntry, { recursive: true, force: true });
	}

	console.log(`✅ Copied ${entries.length} entries from src/ to dist/`);
}

buildDist();
