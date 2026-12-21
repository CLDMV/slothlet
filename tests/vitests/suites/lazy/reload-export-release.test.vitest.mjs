/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/reload-export-release.test.vitest.mjs
 *	@Date: 2026-12-13T00:00:00-08:00 (1797148800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:33:34-08:00 (1797730414)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a reload of a lazy folder lets go of, held or dropped (#1446).
 *
 * @description
 * A node held across a reload of its folder (or of its own path) is the node again afterwards. A node nobody holds is
 * released: with the reference dropped and the collector run before the folder loads again, the old node's export and the
 * old file's plain object are collected, and the folder load reuses the old wrapper as the live node (it is not leaked). A reference dropped with no
 * collection between is a node still alive when the folder loads, and the folder takes it back: it is the live node, so there is
 * nothing to release.
 *
 * @module tests/vitests/suites/lazy/reload-export-release
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_reload_kept_collected");
const ROOT = path.join(process.cwd(), "tmp", "reload-export-release");
const PROBE = path.join(ROOT, "export-release.mjs");

/**
 * Run the probe in a process of its own.
 * @param {string} runtime - The runtime.
 * @param {string} reloadPath - The path reloaded.
 * @param {string} hold - `held`, `dropped` or `gcfirst`.
 * @returns {string} What it printed.
 */
function probe(runtime, reloadPath, hold) {
	const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, runtime, reloadPath, hold], {
		encoding: "utf8",
		timeout: 60_000
	});
	expect(run.stderr).toBe("");
	return run.stdout.trim();
}

describe.each(["async", "live"])("a reload of a lazy folder and what it lets go of (#1446) - %s", (runtime) => {
	beforeAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(path.dirname(ROOT), { recursive: true });
		cpSync(FIXTURE, ROOT, { recursive: true });
	});

	afterAll(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	it.each(["ns", "ns.a"])("reload(%s): a node held across it is the node again", (reloadPath) => {
		expect(probe(runtime, reloadPath, "held")).toContain("same:true");
	});

	it("reload(ns): a reference dropped and collected before the folder loads again leaves nothing: the old export and file object are released", () => {
		const out = probe(runtime, "ns", "gcfirst");
		expect(out).toContain("f:true");
		expect(out).toContain("box:true");
		// The old wrapper is not released: the folder load reuses it as the live node.
		expect(out).toContain("live:true");
		expect(out).toContain("answer:new-f");
	});

	it("reload(ns.a): the node is kept whatever happens to the reference, and answers the new file", () => {
		const out = probe(runtime, "ns.a", "gcfirst");
		expect(out).toContain("answer:new-f");
		expect(probe(runtime, "ns.a", "held")).toContain("answer:new-f");
	});
});
