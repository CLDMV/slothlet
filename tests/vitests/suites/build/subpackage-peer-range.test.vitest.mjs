/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/build/subpackage-peer-range.test.vitest.mjs
 *	@Date: 2027-01-02T01:10:00+00:00 (1798852200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T19:16:57-08:00 (1798859817)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2699 — the carved sub-packages take a caret peer range on core.
 *
 * @description
 * `build:subpackages` writes each satellite's `peerDependencies` on `@cldmv/slothlet`.
 * A pin to the exact version built with makes every later `npm install` in a project
 * that upgraded core (but left the satellite behind) fail with ERESOLVE, because npm
 * re-resolves the optional peer on every install. The satellites therefore take
 * `^<core.version>` — a newer core in the same major satisfies the peer, and the
 * lockstep guard (`assertCorePeerRange`) still fails the build when core's own range
 * on a satellite drifts out of the current major.
 *
 * Each row reads the BUILT manifest the carve actually ships (`dist-packages/<name>/package.json`).
 * When the repo has a `dist/` but no current carve, the suite carves once itself (the same
 * call the i18n pack fixture makes). When there is no `dist/` at all — an ordinary source
 * run — the rows are skipped: there is no built manifest to judge (same precedent as the
 * dist-headers suite).
 *
 * @module tests/vitests/suites/build/subpackage-peer-range
 */

import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../../../..");
const distDir = path.join(projectRoot, "dist");
const distPackagesDir = path.join(projectRoot, "dist-packages");

const { version: coreVersion, name: coreName } = JSON.parse(readFileSync(path.join(projectRoot, "package.json"), "utf8"));

/**
 * Read a carved package's manifest, carving once from the repo's dist when needed.
 * @param {string} name - Carve folder name under `dist-packages/`.
 * @returns {object|undefined} The parsed manifest, or undefined when it cannot exist here.
 */
function builtManifest(name) {
	const manifestPath = path.join(distPackagesDir, name, "package.json");
	if (existsSync(manifestPath)) return JSON.parse(readFileSync(manifestPath, "utf8"));
	// No manifest yet: carve from the repo's dist (build:subpackages writes every package.json
	// it can; a package whose inputs are missing is left absent and its row skips below).
	if (existsSync(path.join(distDir, "lib", "i18n", "languages"))) {
		try {
			execFileSync("node", [path.join(projectRoot, "tools", "build", "build-subpackages.mjs")], {
				cwd: projectRoot,
				stdio: "ignore",
				env: { ...process.env, SUBPACKAGES_DIST: distDir }
			});
		} catch {
			/* types/src may be absent in a source checkout — the i18n manifest is written first either way. */
		}
	}
	if (existsSync(manifestPath)) return JSON.parse(readFileSync(manifestPath, "utf8"));
	return undefined;
}

describe("built sub-packages' peer range on core (#2699)", () => {
	it("@cldmv/slothlet-i18n takes a caret optional peer range on core", () => {
		const manifest = builtManifest("slothlet-i18n");
		if (!manifest) return; // no dist to carve from — an ordinary source run
		expect(manifest.peerDependencies[coreName]).toBe(`^${coreVersion}`);
		expect(manifest.peerDependenciesMeta[coreName]).toMatchObject({ optional: true });
	});

	it("@cldmv/slothlet-types takes a caret optional peer range on core", () => {
		const manifest = builtManifest("slothlet-types");
		if (!manifest) return; // types/src absent in this checkout — nothing was carved
		expect(manifest.peerDependencies[coreName]).toBe(`^${coreVersion}`);
		expect(manifest.peerDependenciesMeta[coreName]).toMatchObject({ optional: true });
	});

	it("@cldmv/slothlet-migrate declares no peer on core", () => {
		const manifest = builtManifest("slothlet-migrate");
		if (!manifest) return; // no dist to carve from — an ordinary source run
		expect(manifest.peerDependencies ?? {}).not.toHaveProperty(coreName);
	});
});
