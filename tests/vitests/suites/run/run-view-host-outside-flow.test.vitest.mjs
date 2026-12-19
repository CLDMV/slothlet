/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-host-outside-flow.test.vitest.mjs
 *	@Date: 2026-12-10T04:35:24-08:00 (1796906124)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T04:44:18-08:00 (1796906658)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The host using an open run's view from outside any flow gets that run, on both runtimes (#1277).
 *
 * @description
 * Run R is open and has set `obj.x = 99`. The host, with no flow of its own (top level, after an await, from a timer, from a
 * promise), uses R's view: a method, a getter, a generator, `Symbol.toPrimitive`, `Symbol.iterator` and `Symbol.hasInstance`
 * all answer `["R", 99]`, as they do from inside a call.
 *
 * Fixture: `api_tests/api_test_run_view_r4` (`data.both`, `data.host`, `data.Probe`).
 * @module tests/vitests/suites/run/run-view-host-outside-flow
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_view_r4/api");
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const R = ["R", 99];

const MEMBERS = {
	method: (view) => view.data.both(),
	getter: (view) => view.data.host.both,
	generator: (view) => view.data.host.steps().next().value,
	toPrimitive: (view) => JSON.parse(`${view.data.host}`),
	iterator: (view) => [...view.data.host][0],
	hasInstance: (view) => {
		globalThis.r5seen = null;
		({}) instanceof view.data.Probe;
		return globalThis.r5seen;
	}
};

const PLACES = {
	"top level": (fn) => fn(),
	"after an await": async (fn) => {
		await Promise.resolve();
		await new Promise((resolve) => setImmediate(resolve));
		return fn();
	},
	"from a timer": (fn) => new Promise((resolve, reject) => setTimeout(() => Promise.resolve().then(fn).then(resolve, reject), 1)),
	"from a promise": (fn) => Promise.resolve().then(fn)
};

describe.each(CONFIGS)("the host outside any flow uses an open run's view ($mode, $runtime)", ({ mode, runtime }) => {
	const opened = [];

	afterEach(async () => {
		for (const api of opened.splice(0)) await api.slothlet.shutdown();
	});

	/**
	 * Open run R, let it set `obj.x`, and hand `body` its view from outside the run's flow while R stays open.
	 * @param {function(object): Promise<*>} body - Gets R's view.
	 * @returns {Promise<*>} What `body` answered.
	 */
	async function withOpenRun(body) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		opened.push(api);
		await api.data.both();
		let release;
		const hold = new Promise((resolve) => (release = resolve));
		let ready;
		const opening = new Promise((resolve) => (ready = resolve));
		const running = api.slothlet.context.run.self({ who: "R" }, async (view) => {
			view.data.obj.x = 99;
			ready(view);
			await hold;
		});
		try {
			return await body(await opening);
		} finally {
			release();
			await running;
		}
	}

	describe.each(Object.entries(PLACES))("%s", (_place, at) => {
		it.each(Object.entries(MEMBERS))("%s answers for R", async (_member, use) => {
			const answered = await withOpenRun((view) => at(() => use(view)));
			expect(answered).toEqual(R);
		});
	});
});
