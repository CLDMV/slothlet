/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-kept-open-runs.test.vitest.mjs
 *	@Date: 2026-12-14T00:13:25-08:00 (1797236005)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:13:25-08:00 (1797236005)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run nested in a run that was open before a reload starts on the outer run's copy (#1453, docs/RELOAD.md): the outer
 * run read `y` before the files changed and the host reloaded, so the nested runs, adding to the api or adding nothing, one
 * and two deep, read `y` as the outer copy read it, whatever the reload's path. A file the outer copy never read takes the
 * reload's version in lazy mode; eager mode's copy read every file when it was built. The probe runs alone in a plain node
 * process: inside the test runner a run reads fresh files either way.
 * @module tests/vitests/suites/lazy/reload-kept-open-runs
 */

import path from "node:path";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_kept_nested_runs");
const ROOT = path.join(process.cwd(), "tmp", "reload-kept-open-runs");
const PROBE = path.join(ROOT, "nested-open.mjs");

describe.each([
	{ mode: "eager", runtime: "async", fresh: "1" },
	{ mode: "eager", runtime: "live", fresh: "1" },
	{ mode: "lazy", runtime: "async", fresh: "2" },
	{ mode: "lazy", runtime: "live", fresh: "2" }
])("a run nested in a run open before a reload starts on the outer run's copy (#1453) > $mode $runtime", ({ mode, runtime, fresh }) => {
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

	/**
	 * The answers the innermost run gives for a case, and what they are: the outer copy's `y`, the reload's version for a file the
	 * outer copy never read in lazy mode (eager's copy read every file when it was built), and the new files for a run that
	 * reloads inside itself and for a run under partial isolation, whose nested runs read the instance's tree.
	 * @param {object} shape - The case.
	 * @returns {Record<string, string>} The expected answers.
	 */
	const expectedFor = (shape) =>
		shape.inner || shape.isolation === "partial"
			? { y: "y2", z: "z2", w: "w2", u: "u2" }
			: { y: "y1", z: `z${fresh}`, w: `w${fresh}`, u: `u${fresh}` };

	const SHAPES = [];
	for (const target of ["ns", "ns.sub"]) {
		for (const adds of [true, false])
			for (const depth of [1, 2])
				SHAPES.push({
					label: `reload(${target}), nested runs ${adds ? "adding to the api" : "adding nothing"}, ${depth} deep`,
					target,
					adds,
					depth
				});
	}
	SHAPES.push(
		{ label: "reload(.) of the root module, adding, 1 deep", target: ".", adds: true, depth: 1 },
		{ label: "reload(.) of the root module, adding nothing, 2 deep", target: ".", adds: false, depth: 2 },
		{ label: "partial isolation, 2 deep", target: "ns", adds: true, depth: 2, isolation: "partial" },
		{ label: "permissions with a deny policy, 1 deep", target: "ns", adds: true, depth: 1, deny: true },
		{ label: "a reload inside the innermost run, 2 deep, adding", target: "ns", adds: true, depth: 2, inner: true },
		{ label: "a reload inside the innermost run, 1 deep, adding nothing", target: "ns", adds: false, depth: 1, inner: true }
	);
	for (const shape of SHAPES) {
		it(shape.label, () => {
			const answered =
				report[
					JSON.stringify([shape.target, shape.adds, shape.depth, shape.isolation ?? "full", shape.deny === true, shape.inner === true])
				];
			const expected = expectedFor(shape);
			expect(answered.api, "through the api, inside the run").toEqual(expected);
			expect(answered.view, "through the innermost run's view").toEqual(expected);
		});
	}
});
