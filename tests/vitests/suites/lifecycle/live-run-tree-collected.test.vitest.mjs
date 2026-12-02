/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/live-run-tree-collected.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T02:49:36-08:00 (1796208576)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance one of whose runs got a tree of its own (the run called `api.slothlet.api.add()` inside
 * itself) is collected after `shutdown()`, on both runtimes, in both modes, under both isolations (#1138). On the live
 * runtime the run's flow is stamped onto the promises the mount made, and Node keeps the promise a module was loaded
 * with for the life of the process, so the store the stamp carries — and with it the instance — must be released at
 * shutdown.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_shutdown_collected/run-tree.mjs` loads a two-leaf api, opens a run that mounts a module (or, for
 * the `noTree` control, one that does not), shuts the instance down, drops it and reports whether it was collected.
 * @module tests/vitests/suites/lifecycle/live-run-tree-collected
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_shutdown_collected/run-tree.mjs");

describe("an instance with a run tree is collected after shutdown", () => {
	for (const runtime of ["live", "async"]) {
		for (const mode of ["eager", "lazy"]) {
			for (const isolation of ["full", "partial"]) {
				for (const scenario of ["tree", "noTree"]) {
					it(`${runtime}, ${mode}, ${isolation}, run with ${scenario === "tree" ? "a mounted module" : "no tree"}`, () => {
						const run = spawnSync(
							process.execPath,
							["--expose-gc", "--conditions=slothlet-dev", PROBE, runtime, mode, isolation, scenario],
							{ encoding: "utf8", timeout: 90_000 }
						);
						expect(run.stderr).toBe("");
						expect(run.stdout.trim()).toBe("collected");
					}, 120_000);
				}
			}
		}
	}
});
