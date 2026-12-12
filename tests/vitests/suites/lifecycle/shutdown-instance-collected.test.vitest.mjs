/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/shutdown-instance-collected.test.vitest.mjs
 *	@Date: 2026-11-29T14:39:56-08:00 (1795991996)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T15:44:26-08:00 (1795995866)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance that has shut down, and that nothing else holds, is garbage collected (#1080), on both
 * runtimes and in both modes. Node never unloads an ES module, so nothing a module's load or a leaf's function keeps
 * may hold the instance after `shutdown()`.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_shutdown_collected/collected.mjs` loads a one-leaf api, calls it, shuts it down, drops it and
 * reports whether it was collected.
 * @module tests/vitests/suites/lifecycle/shutdown-instance-collected
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_shutdown_collected/collected.mjs");

describe("a shut-down instance is collected", () => {
	for (const runtime of ["async", "live"]) {
		for (const mode of ["eager", "lazy"]) {
			it(`${runtime}, ${mode}`, () => {
				const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, runtime, mode], {
					encoding: "utf8",
					timeout: 60_000
				});
				expect(run.stderr).toBe("");
				expect(run.stdout.trim()).toBe("collected");
			}, 70_000);
		}
	}
});
