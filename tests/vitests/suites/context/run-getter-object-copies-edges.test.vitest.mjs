/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-getter-object-copies-edges.test.vitest.mjs
 *	@Date: 2026-12-03T04:38:00-08:00 (1796301480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T04:38:00-08:00 (1796301480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Edges of a plain object a member getter answers as the run's own (#1143): a chained getter that reads
 * the member it answers off its receiver holds the same copy, an array a getter answers is the run's own copy like a
 * plain object is, and a scope opened inside a full-isolation run writes to the instance through it as it did before.
 * @description
 * Fixture: `api_tests/api_test_run_getter_plain_edge`. Its `holder` module exports `obj` and `chained` (which answers
 * what `obj` answers, read off its receiver) answering the same plain object, and `list` answering an array; `probe`
 * reads what they hold without the getters, and `writer` writes through its own `self`.
 * @module tests/vitests/suites/context/run-getter-object-copies-edges
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_getter_plain_edge/api");

const MODES = ["eager", "lazy"];
const RUNTIMES = ["async", "live"];

/**
 * Load the fixture, with the modules the rows reach so lazy mode has them loaded.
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

describe.each(MODES)("a chained getter's answer in a full-isolation run (%s)", (mode) => {
	describe.each(RUNTIMES)("%s runtime, permissions off", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("through api it answers the same copy the getter it reads answers", async () => {
			api = await load(mode, runtime);
			await inRun(api, async () => {
				expect(api.holder.chained).toBe(api.holder.obj);
				api.holder.chained.n = 5;
				expect(api.holder.obj.n).toBe(5);
			});
			expect(api.probe.readShared()).toBe(1);
		});

		it("a module's write through obj reads back through chained as its own", async () => {
			api = await load(mode, runtime);
			let seen;
			await inRun(api, async () => {
				seen = await api.writer.writeChained(7);
			});
			expect(seen).toBe(7);
			expect(api.probe.readShared()).toBe(1);
		});
	});

	describe.each(RUNTIMES)("%s runtime, permissions on", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("through api it answers the same copy the getter it reads answers", async () => {
			api = await load(mode, runtime, true);
			await inRun(api, async () => {
				expect(api.holder.chained).toBe(api.holder.obj);
				api.holder.chained.n = 5;
				expect(api.holder.obj.n).toBe(5);
			});
			expect(api.probe.readShared()).toBe(1);
		});
	});
});

describe.each(MODES)("an array a getter answers in a full-isolation run (%s)", (mode) => {
	describe.each(RUNTIMES)("%s runtime, permissions off", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a write through api stays in the run, and the instance keeps its own array", async () => {
			api = await load(mode, runtime);
			await inRun(api, async () => {
				api.holder.list.push("c");
				expect(api.holder.list.length).toBe(3);
				expect(api.holder.list).toBe(api.holder.list);
			});
			expect(api.probe.readListLength()).toBe(2);
		});

		it("a module's push through its own self stays in the run", async () => {
			api = await load(mode, runtime);
			let seen;
			await inRun(api, async () => {
				seen = await api.writer.pushList("c");
			});
			expect(seen).toBe(3);
			expect(api.probe.readListLength()).toBe(2);
		});
	});
});

describe.each(MODES)("a scope inside a full-isolation run (%s)", (mode) => {
	describe.each(RUNTIMES)("%s runtime, permissions off", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a module's write inside the scope reaches the instance, and api reads it too", async () => {
			api = await load(mode, runtime);
			await inRun(api, async () => {
				await inPartial(api, async () => {
					await api.writer.writeObj(7);
					expect(api.holder.obj.n).toBe(7);
				});
			});
			expect(api.probe.readShared()).toBe(7);
		});
	});

	describe.each(RUNTIMES)("%s runtime, permissions on", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a module's write inside the scope reaches the instance, and api reads it too", async () => {
			api = await load(mode, runtime, true);
			await inRun(api, async () => {
				await inPartial(api, async () => {
					await api.writer.writeObj(7);
					expect(api.holder.obj.n).toBe(7);
				});
			});
			expect(api.probe.readShared()).toBe(7);
		});
	});
});

describe.each(MODES)("edges that hold as they did (%s)", (mode) => {
	describe.each(RUNTIMES)("%s runtime, permissions off", (runtime) => {
		let api;
		afterEach(async () => {
			await api?.slothlet?.shutdown?.();
			api = null;
		});

		it("a partial scope outside any run reaches the instance through a module's self", async () => {
			api = await load(mode, runtime);
			let seen;
			await inPartial(api, async () => {
				seen = await api.writer.writeObj(5);
				expect(seen).toBe(5);
			});
			expect(seen).toBe(5);
			expect(api.probe.readShared()).toBe(5);
		});
	});
});
