/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/run-own-variable.mjs
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:30:00-08:00 (1798057800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared pieces of the rows for a change a module makes through its own variable inside a run (#2287): the
 * configurations, an instance with runs held open by a loop, and a lane that calls from outside every run.
 * @description
 * A run is opened with `run.self()` around a loop that takes one job at a time, so a row opens runs, calls into them
 * one after the other and reads, with the runs staying open between the steps. A partial run is a `scope()` with
 * partial isolation around the same loop. The lane is a loop started outside every run: a call put to it runs outside
 * every run, also while a run's callback is running. No row waits for time: a call waits at a gate the row opens, and a
 * timer the fixture starts sends a signal when it has run.
 * @module tests/vitests/setup/run-own-variable
 */

import slothlet from "@cldmv/slothlet";

/** What the fixtures and the rows share (see `api_tests/api_test_2287_own_variable/lib/state.mjs`). */
export const G = (globalThis[Symbol.for("slothlet.test.2287")] ??= {});

const PERMISSIONS = {
	none: {},
	off: { permissions: { mode: "off" } },
	on: { permissions: { mode: "on", policy: "allow", rules: [] } }
};

/** Eager and lazy, async and live, permissions not configured, off and on. */
export const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => Object.keys(PERMISSIONS).map((permissions) => ({ mode, runtime, permissions })))
);

/**
 * Open a run (or a partial run) around a loop that takes jobs one at a time.
 * @param {object} api - The instance.
 * @param {string} [how] - "full" or "partial".
 * @returns {{do: Function, close: Function}} Call into the run; end it.
 */
export function openRun(api, how = "full") {
	const queue = [];
	let wake = null;
	const next = () => (queue.length > 0 ? Promise.resolve(queue.shift()) : new Promise((resolve) => (wake = resolve)));
	const loop = async (view) => {
		for (;;) {
			const job = await next();
			if (job === null) return;
			try {
				job.ok(await job.fn(view));
			} catch (error) {
				job.fail(error);
			}
		}
	};
	const finished =
		how === "full"
			? api.slothlet.context.run.self({}, loop)
			: api.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => loop(null) });
	const push = (job) => {
		if (wake !== null) {
			const resume = wake;
			wake = null;
			resume(job);
		} else queue.push(job);
	};
	return {
		do: (fn) => new Promise((ok, fail) => push({ fn, ok, fail })),
		close: async () => {
			push(null);
			await finished;
		}
	};
}

/**
 * A loop started outside every run: what is put to it runs outside every run.
 * @returns {{out: Function, stop: Function}} Call from outside every run; end the loop.
 */
export function startLane() {
	const jobs = [];
	let wake = () => {};
	let stopped = false;
	const finished = (async () => {
		while (!stopped) {
			if (jobs.length === 0) await new Promise((resolve) => (wake = resolve));
			const job = jobs.shift();
			if (!job) continue;
			try {
				job.ok(await job.fn());
			} catch (error) {
				job.fail(error);
			}
		}
	})();
	return {
		out: (fn) =>
			new Promise((ok, fail) => {
				jobs.push({ fn, ok, fail });
				wake();
			}),
		stop: async () => {
			stopped = true;
			wake();
			await finished;
		}
	};
}

/**
 * An instance of a fixture with the lane and the runs a row opens, closed together.
 * @param {string} base - The fixture's api folder.
 * @param {{mode: string, runtime: string, permissions: string}} config - The configuration.
 * @param {object} [extra] - More options for the instance, such as `typescript`.
 * @returns {Promise<{api: object, lane: object, open: Function, close: Function}>} The rig.
 */
export async function makeRig(base, config, extra = {}) {
	const api = await slothlet({
		base,
		mode: config.mode,
		runtime: config.runtime,
		silent: true,
		...PERMISSIONS[config.permissions],
		...extra
	});
	const lane = startLane();
	const runs = [];
	return {
		api,
		lane,
		/** Open a run and wait until it is taking jobs. */
		open: async (how = "full") => {
			const run = openRun(api, how);
			runs.push(run);
			await run.do(() => 0);
			return run;
		},
		close: async () => {
			for (const run of runs.splice(0)) await run.close();
			await lane.stop();
			await api.slothlet.shutdown();
		}
	};
}

/**
 * A gate a call waits at until the row lets it go on.
 * @returns {Function} Lets the waiting call go on.
 */
export function newGate() {
	let go;
	G.gate = new Promise((resolve) => (go = resolve));
	return go;
}
