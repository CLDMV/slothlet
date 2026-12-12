/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/scheduler-timer-clears-itself.test.vitest.mjs
 *	@Date: 2026-11-29T23:13:34-08:00 (1796022814)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:30-08:00 (1796023170)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A one-shot timer a run set, cleared from inside its own callback.
 *
 * @description
 * A run's timer is the run's work until its callback has run. A callback that clears its own timer (a no-op for a timer
 * already firing, as without slothlet) releases nothing a second time: the run's copy is let go once, and the counts
 * come back to where they started.
 * @module tests/vitests/suites/context/scheduler-timer-clears-itself
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { runCopyCounts } from "#helpers/flow-stores";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_scheduler_held_clear/api");

/**
 * Let a few macrotasks pass: teardown runs on one once the work that finished a run has.
 * @returns {Promise<void>}
 */
async function idle() {
	for (let index = 0; index < 4; index++) await new Promise((resolve) => setImmediate(resolve));
}

describe.each([["async"], ["live"]])("a run's timer cleared inside its own callback — %s runtime", (runtime) => {
	it("runs the callback once and lets the run's copy go", async () => {
		const baseline = runCopyCounts();
		const api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
		try {
			let calls = 0;
			let fired;
			const done = new Promise((resolve) => (fired = resolve));
			await api.slothlet.context.run({}, () => {
				api.slothlet.metadata.global("tag", "run");
				const handle = setTimeout(() => {
					calls++;
					clearTimeout(handle);
					fired();
				}, 1);
			});
			await done;
			await idle();
			expect(calls).toBe(1);
			expect(runCopyCounts()).toEqual(baseline);
		} finally {
			await api.slothlet.shutdown();
		}
	});
});
