/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/scheduler-held-clear-after-shutdown.test.vitest.mjs
 *	@Date: 2026-11-29T10:00:55-08:00 (1795975255)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T10:07:20-08:00 (1795975640)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A timer a `run()` / `scope()` set, cleared by the id its handle answered as a primitive
 * (`clearTimeout(+timer)`) after the scheduler patch was turned off and on again, still ends the run's work.
 *
 * @description
 * `restart()` on the only instance turns every boundary patch off and on again, and keeps the runs open across it with
 * their copies. A timer a run set keeps that run's copy until it fires or is cleared, and code that took the timer's id
 * in the run clears it by that id after the restart as it would before. The id has to lead to the timer's hold then
 * too, or the run's copy is kept for good: a cleared timer never fires.
 *
 * Fixture: `api_tests/api_test_scheduler_held_clear/api/calls/calls.mjs`, a leaf for the instance to load.
 * @module tests/vitests/suites/context/scheduler-held-clear-after-shutdown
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

/**
 * What the counts look like with no run live and no copy held.
 * @type {{runs: number, held: number, readThrough: number}}
 */
const BASELINE = { runs: 0, held: 0, readThrough: 0 };

/**
 * What the counts look like while one run's copy is kept.
 * @type {{runs: number, held: number}}
 */
const KEPT = { runs: 1, held: 1 };

describe.each([["async"], ["live"]])("a held timer cleared by its id after the scheduler patch went off — %s runtime", (runtime) => {
	it("a timer and an interval a run set, cleared by their ids after restart(), no longer keep the copy", async () => {
		expect(runCopyCounts()).toEqual(BASELINE);
		const api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
		try {
			const ids = {};
			await api.slothlet.context.run({}, () => {
				// A write in the run: the run works on a copy of its own, which the counts show.
				api.slothlet.metadata.global("tag", "run");
				ids.timeout = +setTimeout(() => {}, 60_000);
				ids.string = String(Number(setTimeout(() => {}, 60_000)));
				ids.interval = +setInterval(() => {}, 60_000);
			});
			await idle();
			expect(runCopyCounts()).toMatchObject(KEPT);
			// The restart keeps the run open, with its copy (and the copy of the instance it rebuilt from).
			await api.slothlet.restart();
			await idle();
			expect(runCopyCounts().runs).toBe(1);
			clearTimeout(ids.timeout);
			clearTimeout(ids.string);
			await idle();
			expect(runCopyCounts().runs).toBe(1);
			clearInterval(ids.interval);
			await idle();
			expect(runCopyCounts()).toEqual(BASELINE);
		} finally {
			await api.slothlet.shutdown();
		}
		expect(runCopyCounts()).toEqual(BASELINE);
	});

	it("a timer cleared by its id after the last shutdown changes nothing", async () => {
		const api = await slothlet({ base: BASE, runtime, mode: "eager", silent: true });
		let id;
		await api.slothlet.context.run({}, () => {
			id = +setInterval(() => {}, 60_000);
		});
		await api.slothlet.shutdown();
		expect(runCopyCounts()).toEqual(BASELINE);
		clearInterval(id);
		await idle();
		expect(runCopyCounts()).toEqual(BASELINE);
	});
});
