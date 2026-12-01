/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/shutdown-instance-collected-object.test.vitest.mjs
 *	@Date: 2026-11-30T23:32:58-08:00 (1796110378)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:42:45-08:00 (1796110965)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance whose api holds a node built from an object a file exports is still garbage collected
 * once it has shut down and nothing else holds it, on both runtimes and in both modes. The exported object lives as
 * long as the process (Node never unloads an ES module), so nothing slothlet keys by that object may hold the
 * instance.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_shutdown_collected_object/collected.mjs` loads the api, loads every file, reads the object's members, shuts the
 * instance down, drops it and reports whether it was collected.
 * @module tests/vitests/suites/lifecycle/shutdown-instance-collected-object
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_shutdown_collected_object/collected.mjs"
);

describe("a shut-down instance holding a file's exported object is collected", () => {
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
