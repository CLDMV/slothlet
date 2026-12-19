/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-nested-runs.test.vitest.mjs
 *	@Date: 2026-12-13T21:27:15-08:00 (1797226035)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T21:27:15-08:00 (1797226035)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run nested in another run reads the files a reload picked up (#1453): after a folder's files change and
 * the folder reloads, runs nested two to four deep, each adding to the api, answer the new file in the innermost run,
 * whether the outer run read nothing, only the first file, or every file, as the files read in plain JS. The probe runs
 * alone in a plain node process: inside the test runner a run reads fresh files either way.
 * @module tests/vitests/suites/lazy/reload-kept-nested-runs
 */

import path from "node:path";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_kept_nested_runs");
const ROOT = path.join(process.cwd(), "tmp", "reload-kept-nested-runs");
const PROBE = path.join(ROOT, "nested.mjs");

/** What the four files answer after the change: each file's name and the version. */
const FRESH = { y: "y2", z: "z2", w: "w2", u: "u2" };

describe.each([
	{ mode: "eager", runtime: "async", name: "eager async" },
	{ mode: "eager", runtime: "live", name: "eager live" },
	{ mode: "lazy", runtime: "async", name: "lazy async" },
	{ mode: "lazy", runtime: "live", name: "lazy live" }
])("a run nested in another reads the reloaded files (#1453) > $name", ({ mode, runtime }) => {
	let report;

	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.dirname(ROOT), { recursive: true });
		cpSync(FIXTURE, ROOT, { recursive: true });
		const run = spawnSync(process.execPath, ["--conditions=slothlet-dev", PROBE, mode, runtime], { encoding: "utf8", timeout: 400_000 });
		expect(run.stderr).toBe("");
		report = JSON.parse(
			run.stdout
				.trim()
				.split(/\r?\n/)
				.filter((line) => line.startsWith("{"))
				.pop()
		);
	}, 420_000);

	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	for (const target of ["ns", "ns.sub"]) {
		for (const outer of ["nothing", "y", "all"]) {
			for (const depth of [2, 3, 4]) {
				it(`reload(${target}), outer run reads ${outer}, ${depth} runs deep`, () => {
					const answered = report[`${target}|${outer}|${depth}`];
					expect(answered.api, "through the api").toEqual(FRESH);
					expect(answered.view, "through the innermost run's view").toEqual(FRESH);
				});
			}
		}
	}
});
