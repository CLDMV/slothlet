/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/i18n/i18n-pack-staging-dist.test.vitest.mjs
 *	@Date: 2026-12-06T17:10:04-08:00 (1796605804)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T17:16:55-08:00 (1796606215)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Staging the `@cldmv/slothlet-i18n` test pack holds the `dist/` a run already has (#1174).
 *
 * @description
 * Staging carves the pack from a dist. When the repo already has one — the ship-ready build
 * `build:ci` leaves, or whatever a prior step built — staging carves from it as it stands and never
 * builds into or otherwise modifies it: the dist is hashed before and after staging, and the hashes
 * must match. To make a rebuild visible even where one would be content-identical, a marker line no
 * `build:dist` copy carries is appended to an existing dist file first: a staging that rebuilt the
 * dist from source would drop it and move the hash. Skipped when `dist/` is absent (an ordinary
 * source run — there is nothing to hold staging to there).
 * @module tests/vitests/suites/i18n/i18n-pack-staging-dist
 */

import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { packDir, stageI18nPack } from "../../setup/i18n-pack-fixture.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const distDir = path.join(projectRoot, "dist");

/** A line no `build:dist` copy carries: its disappearance proves the dist was rebuilt from source. @type {string} */
const PROBE = "\n// i18n-pack-staging-dist-probe — no build:dist copy carries this line\n";

/**
 * Hash a directory tree: the relative-shape walk order plus every file's bytes, so a rebuilt tree
 * (identical content, new inodes and mtimes) hashes the same and a changed file moves the hash.
 * @param {string} dir - Directory to hash.
 * @returns {string} The hex digest.
 */
function hashTree(dir) {
	const hash = createHash("sha256");
	for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			hash.update(`d ${entry.name}\n`);
			hash.update(hashTree(full));
		} else {
			hash.update(`f ${entry.name}\n`);
			hash.update(readFileSync(full));
		}
	}
	return hash.digest("hex");
}

describe.skipIf(!existsSync(distDir))("i18n pack staging leaves an existing dist alone (#1174)", () => {
	it("carves the pack without rebuilding the dist the repo already has", () => {
		// The marker line goes in before the first hash: a staging that rebuilt the dist from source
		// would drop it from the file it lands in and move the tree hash with it.
		const probeFile = path.join(distDir, "slothlet.mjs");
		appendFileSync(probeFile, PROBE);
		// Drop the carved pack so staging takes the carve path — the runner stages before the suites
		// run, so the pack would otherwise already exist and staging would have nothing to do.
		rmSync(path.join(projectRoot, "dist-packages", "slothlet-i18n"), { recursive: true, force: true });
		const before = hashTree(distDir);
		const restore = stageI18nPack(projectRoot);
		try {
			expect(hashTree(distDir)).toBe(before);
		} finally {
			restore();
			// Take the marker line back off (best effort) so the dist the run leaves behind is as it
			// was found; after a staging that rebuilt the dist there is nothing to take off.
			try {
				const content = readFileSync(probeFile, "utf8");
				if (content.endsWith(PROBE)) writeFileSync(probeFile, content.slice(0, -PROBE.length));
			} catch {
				/* the dist is a build artifact; a leftover marker line is harmless */
			}
		}
	});

	it("stages the pack into node_modules without leaving a scratch build behind", () => {
		// The carve path may build a scratch dist when the repo has none; either way, no scratch tree
		// is left in the repo's tmp/ once staging returns.
		rmSync(path.join(projectRoot, "dist-packages", "slothlet-i18n"), { recursive: true, force: true });
		const restore = stageI18nPack(projectRoot);
		try {
			expect(existsSync(packDir(projectRoot))).toBe(true);
			expect(existsSync(path.join(projectRoot, "tmp", "i18n-pack-build"))).toBe(false);
		} finally {
			restore();
		}
	});
});
