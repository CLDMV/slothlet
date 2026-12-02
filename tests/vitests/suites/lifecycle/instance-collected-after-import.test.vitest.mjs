/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/instance-collected-after-import.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T10:17:12-08:00 (1796235432)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance whose code started a dynamic `import()` — in a run's callback, in a leaf called inside a
 * run, or in a leaf called outside any run — is collected after `shutdown()`, on the async runtime, in both modes and
 * under both isolations (#1139). Node keeps the promise a module was loaded with — in its module-load cache — for the
 * life of the process, and a load started in one of the instance's flows carries the flow's store, which keeps the
 * instance, so the store must be released at the shutdown. A run that only mounts a module is the control: its load
 * stores are released already (#1080).
 *
 * The checks of what the reads answer run beside the collection ones: a late continuation of the flow, a reload after
 * the shutdown (which takes the instance's released flows back), the file imported again after the shutdown, a
 * restart, and two instances. What they read is what the instance answered while it was up; the shutdown releases the
 * store without changing any of it. A run that was open at the shutdown and returns after it is collected too: the
 * shutdown held its store for the run's own end.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_shutdown_collected_import/import-collected.mjs` loads the api, runs the scenario, shuts the
 * instance down, drops it and reports whether it was collected, alongside what the scenario's reads answered.
 * @module tests/vitests/suites/lifecycle/instance-collected-after-import
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_shutdown_collected_import/import-collected.mjs"
);

/**
 * Runs the probe child and answers what it reported. The child's exit status is asserted rather than its stderr: the
 * verdict is the child's stdout alone, and an unrelated engine warning there must not fail the check (only what the
 * child itself signals does — a crash shows in the status).
 * @param {string[]} args - The probe's arguments (runtime, mode, isolation, scenario).
 * @returns {object} What the probe reported, or `{ skipped: true }` where the platform has no `gc()`.
 */
function probe(args) {
	const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, ...args], {
		encoding: "utf8",
		timeout: 90_000
	});
	expect(run.status).toBe(0);
	return JSON.parse(run.stdout.trim());
}

describe("an instance whose code imported a module is collected after shutdown", () => {
	for (const mode of ["eager", "lazy"]) {
		for (const isolation of ["full", "partial"]) {
			for (const [scenario, what] of [
				["runImport", "a run's callback import"],
				["leafRun", "a leaf import inside a run"],
				["leafNoRun", "a leaf import outside any run"],
				["mount", "a mounted module only"]
			]) {
				it(`async, ${mode}, ${isolation}, ${what}`, (ctx) => {
					const out = probe(["async", mode, isolation, scenario]);
					if (out.skipped) return ctx.skip();
					expect(out.a).toBe("collected");
				}, 120_000);
			}
		}
	}

	it("async, eager, full, a late continuation of the flow reads what it read while the instance was up", (ctx) => {
		const out = probe(["async", "eager", "full", "late"]);
		if (out.skipped) return ctx.skip();
		expect(out).toEqual({
			late: { get: "THREW INSTANCE_SHUT_DOWN", leaf: "THREW CONTEXT_NOT_FOUND", self: "THREW CONTEXT_NOT_FOUND" },
			a: "collected"
		});
	}, 120_000);

	for (const mode of ["eager", "lazy"]) {
		for (const isolation of ["full", "partial"]) {
			it(`async, ${mode}, ${isolation}, a reload after the shutdown takes the released flows back, and they read what they read while the instance was up`, (ctx) => {
				const out = probe(["async", mode, isolation, "lateReload"]);
				if (out.skipped) return ctx.skip();
				expect(out).toEqual({
					late: { get: { k: 1 }, leaf: '{"k":1}', viaApi: '{"k":1}' },
					a: "collected"
				});
			}, 120_000);
		}
	}

	for (const mode of ["eager", "lazy"]) {
		for (const isolation of ["full", "partial"]) {
			it(`async, ${mode}, ${isolation}, a run that was open at the shutdown and returns after it does not keep the instance`, (ctx) => {
				const out = probe(["async", mode, isolation, "openRun"]);
				if (out.skipped) return ctx.skip();
				expect(out).toEqual({ run: 1, a: "collected" });
			}, 120_000);
		}
	}

	it("async, eager, full, the file imported again later, and by a second instance", (ctx) => {
		const out = probe(["async", "eager", "full", "again"]);
		if (out.skipped) return ctx.skip();
		expect(out).toEqual({
			hostAfter: "b",
			inB: { v: "b", get: { k: 2 }, leaf: '{"k":2}' },
			a: "collected",
			b: "collected"
		});
	}, 120_000);

	it("async, eager, full, a restart keeps the instance and its runs, then the shutdown collects it", (ctx) => {
		const out = probe(["async", "eager", "full", "restart"]);
		if (out.skipped) return ctx.skip();
		expect(out).toEqual({
			afterRestart: { get: {}, leaf: "{}" },
			runAfter: { get: { k: 3 }, leaf: '{"k":3}' },
			a: "collected"
		});
	}, 120_000);

	it("async, eager, full, two instances: one collected while the other is live", (ctx) => {
		const out = probe(["async", "eager", "full", "two"]);
		if (out.skipped) return ctx.skip();
		expect(out).toEqual({ bAfter: { get: {}, leaf: "{}" }, a: "collected", b: "collected" });
	}, 120_000);
});
