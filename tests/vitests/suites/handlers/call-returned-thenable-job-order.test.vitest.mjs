/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-job-order.test.vitest.mjs
 *	@Date: 2026-12-27T23:39:33-08:00 (1798443573)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T01:40:16-08:00 (1798450816)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which of the engine's promise jobs runs a thenable's `then` (#1369).
 *
 * @description
 * The live runtime tells such a job from an ordinary continuation by its promise: it has no parent, or its parent has not
 * settled, or it runs a second time. An ordinary continuation has a settled parent. A Node version that changes this turns
 * these rows red.
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-job-order
 */

import { promiseHooks } from "node:v8";
import { describe, it, expect, afterEach } from "vitest";

const SHAPES = {
	await: async (thenable) => await thenable,
	"Promise.resolve": async (thenable) => await Promise.resolve(thenable),
	"Promise.all": async (thenable) => await Promise.all([thenable]),
	"return from an async function": async (thenable) => await (async () => thenable)(),
	"return from a then callback": async (thenable) => await Promise.resolve().then(() => thenable),
	"for await": async (thenable) => {
		for await (const value of [thenable]) void value;
	},
	"yield in an async generator": async (thenable) => {
		const made = (async function* () {
			yield thenable;
		})();
		for await (const value of made) void value;
	},
	"a catch chain": async (thenable) => await Promise.reject(new Error("rejected")).catch(() => thenable)
};

describe("the job that runs a thenable's then (#1369)", () => {
	let stop = null;

	afterEach(() => {
		stop?.();
		stop = null;
	});

	/**
	 * Watch the engine's promise jobs.
	 * @returns {function(): (boolean|undefined)} Whether the job running now is one that runs a `then`; undefined for a job of a
	 *   promise made before the watch.
	 */
	function watch() {
		const seen = new WeakMap();
		const running = [];
		stop = promiseHooks.createHook({
			init: (promise, parent) => void seen.set(promise, { parent, runs: 0, settled: false, thenJob: false }),
			before: (promise) => {
				const record = seen.get(promise);
				if (record !== undefined) {
					record.runs++;
					record.thenJob = record.parent === undefined || seen.get(record.parent)?.settled !== true || record.runs > 1;
				}
				running.push(record);
			},
			after: () => void running.pop(),
			settled: (promise) => {
				const record = seen.get(promise);
				if (record !== undefined) record.settled = true;
			}
		});
		return () => running.at(-1)?.thenJob;
	}

	it.each(Object.keys(SHAPES))("%s: told as a job that runs then", async (shape) => {
		const thenJob = watch();
		const jobs = [];
		await SHAPES[shape]({
			then(resolve) {
				jobs.push(thenJob());
				resolve(1);
			}
		});
		expect(jobs).toEqual([true]);
	});

	it("an ordinary continuation is not", async () => {
		const thenJob = watch();
		const jobs = [];
		await (async () => {
			await null;
			jobs.push(thenJob());
			await Promise.resolve().then(() => jobs.push(thenJob()));
		})();
		expect(jobs).toEqual([false, false]);
	});
});
