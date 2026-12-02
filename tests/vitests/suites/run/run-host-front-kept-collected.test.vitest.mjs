/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-kept-collected.test.vitest.mjs
 *	@Date: 2026-12-01T21:56:58-08:00 (1796191018)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T22:11:53-08:00 (1796191913)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A front the host keeps past its instance's end does not keep the instance alive (#981).
 * @description
 * A front held its instance through its place and its state, so a host that kept a front after `shutdown()` kept the
 * whole instance alive, where a plain `Map` it had read would not. The front holds its instance weakly now (a
 * `WeakRef`, nothing else of it): once the instance is gone — after its `shutdown()`, with nothing else holding it —
 * the front acts as an empty object of its kind, and keeping it keeps nothing.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only what the scenario keeps in it:
 * `api_tests/api_test_run_front_kept/kept.mjs` loads an instance, reads the front in a run that has a tree of its
 * own, shuts the instance down, drops it, keeps what the scenario says and reports whether the instance was
 * collected. The plain `Map` the host read outside the run, and an instance nothing of, are the controls: both are
 * collected. When `gc()` is unavailable in the child the probe answers "skipped", and the assertion is skipped, not
 * failed. The live runtime is not covered: it keeps an instance past its `shutdown()` once a run has had a tree of
 * its own, with nothing kept at all — observed while confirming this, and its own concern.
 * @module tests/vitests/suites/run/run-host-front-kept-collected
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_run_front_kept/kept.mjs");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["full", "partial"].map((isolation) => ({ mode, isolation })));

describe("a front the host keeps past its instance's end does not keep the instance alive", () => {
	describe.each(CONFIGS)("($mode, $isolation isolation)", ({ mode, isolation }) => {
		/**
		 * Run the probe, and expect the instance collected unless the child could not collect at all.
		 * @param {string} scenario - What the host keeps: "front", "plain" or "none".
		 * @returns {void}
		 */
		function collected(scenario) {
			const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, "async", mode, isolation, scenario], {
				encoding: "utf8",
				timeout: 60_000
			});
			expect(run.stderr).toBe("");
			// Without `gc()` in the child the probe answers "skipped": the assertion is skipped, never failed.
			if (run.stdout.trim() === "skipped") return;
			expect(run.stdout.trim()).toBe("collected");
		}

		it("an instance nothing of is collected", () => {
			collected("none");
		});

		it("a plain map the host read is collected with the instance", () => {
			collected("plain");
		});

		it("a front the host keeps past the shutdown is collected with the instance", () => {
			collected("front");
		});
	});
});
