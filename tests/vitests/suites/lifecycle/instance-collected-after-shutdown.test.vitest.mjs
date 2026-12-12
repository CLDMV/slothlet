/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/instance-collected-after-shutdown.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T07:57:01-08:00 (1796227021)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance one of whose runs got a tree of its own (the run called `api.slothlet.api.add()` inside
 * itself) is collected after `shutdown()`, on both runtimes, in both modes, under both isolations (#1138). On the live
 * runtime the run's flow is stamped onto the promises the mount made, and Node keeps the promise a module was loaded
 * with for the life of the process, so the store the stamp carries — and with it the instance — must be released at
 * shutdown. So must the starter a record stamped for the instance carries (review 12 finding A): a load a leaf started
 * — with permissions on, inside a run or outside one — holds the instance through its record's starter even where the
 * promise carries no store, and is held for the life of the process just the same.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_shutdown_collected/run-tree.mjs` loads a two-leaf api, opens a run that mounts a module (or, for
 * the `noTree` control, one that does not, or starts a leaf `import()` with permissions on, or has a leaf hand out a
 * promise the engine stamped a starter on and settle it, with permissions on), shuts the instance down, drops it and
 * reports whether it was collected.
 * @module tests/vitests/suites/lifecycle/instance-collected-after-shutdown
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_shutdown_collected/run-tree.mjs");

/**
 * Runs the probe child and answers whether the instance was collected. The child's exit status is asserted rather than
 * its stderr: the collection verdict is the child's stdout alone, and an unrelated engine warning there must not fail
 * the check (only what the child itself signals does — a crash shows in the status).
 * @param {string[]} args - The probe's arguments (runtime, mode, isolation, scenario).
 * @returns {string} "collected" or "kept".
 */
function probe(args) {
	const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, ...args], {
		encoding: "utf8",
		timeout: 90_000
	});
	expect(run.status).toBe(0);
	return run.stdout.trim();
}

describe("an instance is collected after shutdown", () => {
	for (const runtime of ["live", "async"]) {
		for (const mode of ["eager", "lazy"]) {
			for (const isolation of ["full", "partial"]) {
				for (const scenario of ["tree", "noTree"]) {
					it(`${runtime}, ${mode}, ${isolation}, run with ${scenario === "tree" ? "a mounted module" : "no tree"}`, () => {
						expect(probe([runtime, mode, isolation, scenario])).toBe("collected");
					}, 120_000);
				}
			}
		}
	}
	// Review 12 finding A: a load a leaf started keeps the instance through the starter its per-promise record carries,
	// with permissions on, inside a run or outside one. The live runtime only: the async one pins a plain `import()` by
	// its own means (#1139, out of scope here).
	for (const mode of ["eager", "lazy"]) {
		for (const isolation of ["full", "partial"]) {
			for (const scenario of ["permImportRun", "permImportNoRun"]) {
				it(`live, ${mode}, ${isolation}, permissions on, leaf import ${scenario === "permImportRun" ? "in a run" : "outside a run"}`, () => {
					expect(probe(["live", mode, isolation, scenario])).toBe("collected");
				}, 120_000);
			}
		}
	}
	// A promise the engine stamped a starter on (a leaf made it inside its own call, with permissions on) keeps no
	// starter once it has settled: its own settled hook reduces the record to the flow, so the promise — kept alive
	// here past the shutdown — holds no instance.
	for (const mode of ["eager", "lazy"]) {
		for (const isolation of ["full", "partial"]) {
			it(`live, ${mode}, ${isolation}, permissions on, a settled promise the call stamped keeps no starter`, () => {
				expect(probe(["live", mode, isolation, "permHandoff"])).toBe("collected");
			}, 120_000);
		}
	}
});
