/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/dropped-instance-collected.test.vitest.mjs
 *	@Date: 2026-12-01T01:36:19-08:00 (1796117779)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:54:05-08:00 (1796118845)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance dropped without `shutdown()`, that nothing else holds, is garbage collected on both runtimes
 * and in both modes, and what it held goes with it: every entry point a patch wrapped for it is back and the built-ins registry lets its
 * token go (#981, B5). Nothing slothlet keeps for the process (its checks, its context stores, the records of the
 * modules it loaded, which Node keeps for as long as the process runs) may hold a dropped instance.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_dropped_collected/dropped.mjs` loads a one-leaf api, calls it, drops it and reports what is left.
 * @module tests/vitests/suites/lifecycle/dropped-instance-collected
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_dropped_collected/dropped.mjs");

describe("an instance dropped without shutdown is collected", () => {
	for (const runtime of ["async", "live"]) {
		for (const mode of ["eager", "lazy"]) {
			it(`${runtime}, ${mode}`, () => {
				const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, runtime, mode], {
					encoding: "utf8",
					timeout: 60_000
				});
				expect(run.stderr).toBe("");
				const result = JSON.parse(run.stdout.trim());
				expect(result.loaded.changed.length).toBeGreaterThan(0);
				expect(result.loaded.installed).toBe(true);
				expect(result).toMatchObject({ collected: true, changed: [], installed: false });
			}, 70_000);
		}
	}
});
