/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-kept-collected.test.vitest.mjs
 *	@Date: 2026-12-01T21:56:58-08:00 (1796191018)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:58:36-08:00 (1796212716)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A front the host keeps past its instance's end does not keep the instance alive, and answers what it
 * stood for (#981).
 * @description
 * A front held its instance through its place and its state, so a host that kept a front after `shutdown()` kept the
 * whole instance alive, where a plain `Map` it had read would not. The front holds its instance weakly now (a
 * `WeakRef`, nothing else of it): once the instance is gone — after its `shutdown()`, with nothing else holding it —
 * the front answers the last object of the instance's it stood for, held by the front (that object the instance held,
 * so keeping it keeps no more than keeping the `Map` itself does), and keeping the front keeps nothing of the
 * instance. The answer is the same before and after a collection, also when the host dropped `api` without a
 * `shutdown()`.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only what the scenario keeps in it:
 * `api_tests/api_test_run_front_kept/kept.mjs` loads an instance, reads the front in a run that has a tree of its
 * own, shuts the instance down (or not, for the dropped-without-shutdown scenario), drops it, keeps what the scenario
 * says and reports whether the instance was collected and what the kept value answers. The plain `Map` the host read
 * outside the run, and an instance nothing of, are the controls: both are collected, and the plain `Map` answers its
 * content. When `gc()` is unavailable in the child the probe answers "skipped", and the assertion is skipped, not
 * failed. The live runtime is not covered: it keeps an instance past its `shutdown()` once a run has had a tree of
 * its own, with nothing kept at all — observed while confirming this, and its own concern.
 * @module tests/vitests/suites/run/run-host-front-kept-collected
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_run_front_kept/kept.mjs");
const LEAK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_run_front_leak/leak.mjs");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["full", "partial"].map((isolation) => ({ mode, isolation })));

describe("a front the host keeps past its instance's end does not keep the instance alive", () => {
	describe.each(CONFIGS)("($mode, $isolation isolation)", ({ mode, isolation }) => {
		/**
		 * Run the probe, and expect the instance collected and the kept value's answers, unless the child could not
		 * collect at all.
		 * @param {string} scenario - What the host keeps: "front", "plain", "none" or "dropNoShutdown".
		 * @param {object} [answers] - What the kept value answers, when one is kept.
		 * @returns {void}
		 */
		function collected(scenario, answers) {
			const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, "async", mode, isolation, scenario], {
				encoding: "utf8",
				timeout: 60_000
			});
			expect(run.stderr).toBe("");
			const answered = run.stdout.trim();
			// Without `gc()` in the child the probe answers "skipped": the assertion is skipped, never failed.
			if (answered === "skipped") return;
			if (answers === undefined) {
				expect(answered).toBe("collected");
				return;
			}
			const space = answered.indexOf(" ");
			expect(answered.slice(0, space)).toBe("collected");
			expect(JSON.parse(answered.slice(space + 1))).toEqual(answers);
		}

		it("an instance nothing of is collected", () => {
			collected("none");
		});

		it("a plain map the host read is collected with the instance, and answers its content", () => {
			collected("plain", { get: 1, size: 1, keys: "a" });
		});

		it("a front the host keeps past the shutdown is collected with the instance, and answers what it stood for", () => {
			collected("front", { get: 1, size: 1, keys: "a" });
		});

		it("a front kept when the host dropped the instance without a shutdown answers what it stood for", () => {
			collected("dropNoShutdown", { get: 1, size: 1, keys: "a" });
		});

		// A front kept past the shutdown answers the object its path held when the instance ended, deterministically —
		// also when the host replaced it after the run without the front reading it since.
		it("a front kept past the shutdown answers the object its path held then, also when it was replaced unread", () => {
			collected("replacedShutdown", { get: undefined, size: 1, keys: "b" });
		});

		// Without a shutdown the front stands for the instance's object while the instance is reachable, and answers the
		// last object it read once the instance is collected — which one it answers at the read depends on when the
		// instance is collected, as with a `WeakRef` (see docs/CONTEXT-PROPAGATION.md, Limits). Both are accepted here.
		it("a front kept when the host dropped the instance answers an object of the instance's its path held", () => {
			const run = spawnSync(
				process.execPath,
				["--expose-gc", "--conditions=slothlet-dev", PROBE, "async", mode, isolation, "replacedDrop"],
				{
					encoding: "utf8",
					timeout: 60_000
				}
			);
			expect(run.stderr).toBe("");
			const answered = run.stdout.trim();
			if (answered === "skipped") return;
			const space = answered.indexOf(" ");
			expect(answered.slice(0, space)).toBe("collected");
			const answers = JSON.parse(answered.slice(space + 1));
			expect(answers.size).toBe(1);
			expect(answers.keys === "a" || answers.keys === "b").toBe(true);
		});

		// A front the host drops when its run ends is collected while the instance lives: the instance holds its
		// fronts' refs weakly, pruned by a FinalizationRegistry, so nothing of the registry keeps a front or the run's
		// copy of what it stands for alive. A few of the last fronts made may straggle past the collections.
		it("fronts the host drops across many runs are collected while the instance lives", () => {
			const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", LEAK, "async", mode, isolation, "80"], {
				encoding: "utf8",
				timeout: 120_000
			});
			expect(run.stderr).toBe("");
			const answered = run.stdout.trim();
			// Without `gc()` in the child the probe answers "skipped": the assertion is skipped, never failed.
			if (answered === "skipped") return;
			const seen = JSON.parse(answered);
			expect(seen.registered).toBe(160);
			expect(seen.collected).toBeGreaterThanOrEqual(seen.registered - 2);
		});
	});
});
