/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-getter-object-copies.test.vitest.mjs
 *	@Date: 2026-12-02T18:56:01-08:00 (1796266561)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T19:01:14-08:00 (1796266874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain object a member getter answers is the run's own under full isolation (#1143): a write the run
 * makes to it, through `api` or through a module's `self`, stays in the run, the run reads its own write, its identity
 * holds within the run (one copy per original object per run, the same through every getter that answers it), and the
 * instance keeps reading its own value after the run. Under `isolation: "partial"` the write reaches the instance, as
 * before.
 * @description
 * Fixture: `api_tests/api_test_run_getter_plain`. Its `holder` module exports a member getter answering a plain object
 * of its own (`obj`, and `again` answering the same one, `other` answering another), `probe` reads what each holds, and
 * `writer` writes to the first through its own `self`.
 * @module tests/vitests/suites/context/run-getter-object-copies
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_getter_plain/api");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];

/**
 * Load the fixture, with the `holder` module reached so lazy mode has it loaded.
 * @param {string} mode - eager or lazy.
 * @param {string} runtime - async or live.
 * @param {boolean} [permissions=false] - Whether the permission system is on.
 * @returns {Promise<object>} The api.
 */
async function load(mode, runtime, permissions = false) {
	const api = await slothlet({
		base: BASE,
		mode,
		runtime,
		silent: true,
		...(permissions ? { permissions: { mode: "on" } } : {})
	});
	await api.holder;
	await api.probe;
	return api;
}

/**
 * Run `fn` in a run with the default isolation (full).
 * @param {object} api - The api.
 * @param {Function} fn - The body.
 * @returns {Promise<*>} What it returned.
 */
const inRun = (api, fn) => api.slothlet.context.run({}, fn);

/**
 * Run `fn` in a scope with `isolation: "partial"`.
 * @param {object} api - The api.
 * @param {Function} fn - The body.
 * @returns {Promise<*>} What it returned.
 */
const inPartial = (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn });

describe.each(MODES)("a getter's plain object in a full-isolation run (%s)", (mode) => {
	describe.each(RUNTIMES)("%s runtime, permissions off", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a write through api stays in the run, and the instance keeps its own value", async () => {
			api = await load(mode, runtime);
			await inRun(api, async () => {
				api.holder.obj.n = 5;
				expect(api.holder.obj.n).toBe(5);
				// One copy per original object per run: the same through every read and through the getter that answers
				// the same object, and a different one for the object the other getter answers.
				expect(api.holder.obj).toBe(api.holder.obj);
				expect(api.holder.again).toBe(api.holder.obj);
				expect(api.holder.other).not.toBe(api.holder.obj);
				expect(api.holder.other.m).toBe(2);
			});
			expect(api.holder.obj.n).toBe(1);
			expect(api.probe.readShared()).toBe(1);
			expect(api.holder.other.m).toBe(2);
		});

		it("a module's write through its own self stays in the run", async () => {
			api = await load(mode, runtime);
			let seen;
			await inRun(api, async () => {
				seen = await api.writer.writeObj(7);
			});
			expect(seen).toBe(7);
			expect(api.probe.readShared()).toBe(1);
		});

		it("a second run reads the instance's value and keeps its own write", async () => {
			api = await load(mode, runtime);
			await inRun(api, async () => {
				api.holder.obj.n = 5;
			});
			expect(api.probe.readShared()).toBe(1);
			let read;
			await inRun(api, async () => {
				read = api.holder.obj.n;
				api.holder.obj.n = 6;
				expect(api.holder.obj.n).toBe(6);
			});
			expect(read).toBe(1);
			expect(api.probe.readShared()).toBe(1);
		});
	});

	describe.each(RUNTIMES)("%s runtime, permissions on", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a write through api stays in the run, and the instance keeps its own value", async () => {
			api = await load(mode, runtime, true);
			await inRun(api, async () => {
				api.holder.obj.n = 5;
				expect(api.holder.obj.n).toBe(5);
				expect(api.holder.again).toBe(api.holder.obj);
			});
			expect(api.holder.obj.n).toBe(1);
			expect(api.probe.readShared()).toBe(1);
		});

		it("a module's write through its own self stays in the run", async () => {
			api = await load(mode, runtime, true);
			let seen;
			await inRun(api, async () => {
				seen = await api.writer.writeObj(7);
			});
			expect(seen).toBe(7);
			expect(api.probe.readShared()).toBe(1);
		});
	});
});

describe.each(MODES)("a getter's plain object under isolation partial (%s)", (mode) => {
	describe.each(RUNTIMES)("%s runtime", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a write through api reaches the instance, as before", async () => {
			api = await load(mode, runtime);
			await inPartial(api, async () => {
				api.holder.obj.n = 5;
				expect(api.holder.obj.n).toBe(5);
			});
			expect(api.holder.obj.n).toBe(5);
			expect(api.probe.readShared()).toBe(5);
		});
	});
});
