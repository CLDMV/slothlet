/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-node-run-depth.test.vitest.mjs
 *	@Date: 2026-12-13T18:00:00-08:00 (1797213600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T18:00:00-08:00 (1797213600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run with a tree of its own reads the files a reload picked up, at every depth (#1302): after a
 * folder's files change and the folder reloads, a run that adds to the api answers the new file for a file loaded
 * before the change and for files at depths 2 to 4 that load for the first time inside the run, as the files read
 * in plain JS. The probe runs alone in a plain node process: inside the test runner a run reads fresh files either way.
 * @module tests/vitests/suites/lazy/reload-kept-node-run-depth
 */

import path from "node:path";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_kept_runtree");
const ROOT = path.join(process.cwd(), "tmp", "reload-kept-runtree");
const PROBE = path.join(ROOT, "runtree.mjs");

/** What the four files answer after the change: each file's name and the version. */
const FRESH = { y: "y2", z: "z2", w: "w2", u: "u2" };

describe.each([
	{ mode: "eager", runtime: "async", name: "eager async" },
	{ mode: "lazy", runtime: "async", name: "lazy async" },
	{ mode: "lazy", runtime: "live", name: "lazy live" }
])("a run with a tree of its own reads the reloaded files at every depth (#1302) > $name", ({ mode, runtime }) => {
	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.dirname(ROOT), { recursive: true });
		cpSync(FIXTURE, ROOT, { recursive: true });
	});

	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	it("every depth answers the file as it is now, through the api and through the run's view", () => {
		const run = spawnSync(process.execPath, ["--conditions=slothlet-dev", PROBE, mode, runtime], { encoding: "utf8", timeout: 240_000 });
		expect(run.stderr).toBe("");
		const report = JSON.parse(
			run.stdout
				.trim()
				.split(/\r?\n/)
				.filter((line) => line.startsWith("{"))
				.pop()
		);
		for (const target of ["ns", "ns.sub"]) {
			expect(report[target].api, `through the api after reload(${target})`).toEqual(FRESH);
			expect(report[target].view, `through the run's view after reload(${target})`).toEqual(FRESH);
		}
	}, 240_000);
});
