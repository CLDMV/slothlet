/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/instance-collected-after-caught-denial.test.vitest.mjs
 *	@Date: 2026-12-02T23:45:48-08:00 (1796283948)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T00:12:21-08:00 (1796285541)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance one of whose flows caught a permission-denied call and then made a second api operation in
 * the same flow is collected after `shutdown()`, on both runtimes, in both modes and under both isolations (#1144).
 * What kept it was not the refusal or the second operation as such: with the permission system on, the
 * record of which module handed an object back to the host held that module — and with it the instance — for as long
 * as the caller kept the object, so the leaf's answer kept the instance after the shutdown. The record holds the
 * module weakly, so the instance is collected while the caller keeps the answer. The controls beside it: a caught
 * denial with no second api operation, a second api operation with no denial, a caught denial followed by a plain
 * `self` read, and the same flow with the permission system off.
 *
 * The check runs in a child process (`--expose-gc`, the dev condition) with only the instance in it:
 * `api_tests/api_test_shutdown_collected_denial/denial-collected.mjs` loads an instance whose rule denies
 * `flow.** → secret.**`, runs the scenario keeping the leaf's answer the way a caller keeps it, shuts the instance
 * down, drops it and reports whether it was collected, alongside what the leaf read.
 * @module tests/vitests/suites/lifecycle/instance-collected-after-caught-denial
 */

import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROBE = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../api_tests/api_test_shutdown_collected_denial/denial-collected.mjs"
);

/**
 * Runs the probe child and answers what it reported. The child's exit status is asserted rather than its stderr: the
 * verdict is the child's stdout alone, and an unrelated engine warning there must not fail the check (only what the
 * child itself signals does — a crash shows in the status).
 * @param {string[]} args - The probe's arguments (runtime, mode, isolation, scenario, permissions).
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

describe("an instance whose flow caught a refused call and then made another api operation is collected after shutdown", () => {
	for (const runtime of ["async", "live"]) {
		for (const mode of ["eager", "lazy"]) {
			for (const isolation of ["full", "partial"]) {
				it(`${runtime}, ${mode}, ${isolation}, a caught denial followed by a second api operation`, (ctx) => {
					const out = probe([runtime, mode, isolation, "caughtThenCall", "perm=on"]);
					if (out.skipped) return ctx.skip();
					expect(out).toEqual({ r: { peek: "THREW PERMISSION_DENIED", ping: 1 }, a: "collected" });
				}, 120_000);
			}
		}
	}

	for (const [scenario, what] of [
		["caughtOnly", "a caught denial with no second api operation"],
		["callOnly", "a second api operation with no denial"],
		["caughtThenRead", "a caught denial followed by a plain self read"]
	]) {
		it(`async, eager, full, ${what} — the controls`, (ctx) => {
			const out = probe(["async", "eager", "full", scenario, "perm=on"]);
			if (out.skipped) return ctx.skip();
			expect(out.a).toBe("collected");
		}, 120_000);
	}

	it("async, eager, full, a caught refusal followed by a second api operation, permissions off — the control", (ctx) => {
		const out = probe(["async", "eager", "full", "caughtThenCall", "perm=off"]);
		if (out.skipped) return ctx.skip();
		expect(out).toEqual({ r: { peek: "secret", ping: 1 }, a: "collected" });
	}, 120_000);
});
