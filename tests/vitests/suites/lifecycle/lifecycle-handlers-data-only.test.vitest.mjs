/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/lifecycle-handlers-data-only.test.vitest.mjs
 *	@Date: 2026-11-29T17:36:26-08:00 (1796002586)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T17:47:48-08:00 (1796003268)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lifecycle handler, given in the `lifecycle` config option or added with
 * `api.slothlet.lifecycle.on()`, is called with the event's data alone. Slothlet's own lifecycle token is framework
 * internal and never reaches a handler.
 * @module tests/vitests/suites/lifecycle/lifecycle-handlers-data-only
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

for (const { config, name } of getMatrixConfigs()) {
	describe(`lifecycle handlers get the data only - ${name}`, () => {
		/** @type {any} */
		let api = null;

		afterEach(async () => {
			try {
				if (api) await api.shutdown();
			} catch {
				/* already shut down */
			}
			api = null;
		});

		it("calls config and runtime handlers with one argument on every event", async () => {
			const calls = [];
			const record = (source) =>
				function (...args) {
					calls.push({ source, count: args.length, hasData: args[0] !== null && typeof args[0] === "object" });
				};
			const events = ["init", "impl:created", "impl:changed", "shutdown"];
			const lifecycle = {};
			for (const event of events) lifecycle[event] = record(`config ${event}`);
			api = await slothlet({
				...config,
				base: TEST_DIRS.API_TEST,
				silent: true,
				api: { mutations: { reload: true, add: true } },
				lifecycle
			});
			for (const event of events) api.slothlet.lifecycle.on(event, record(`runtime ${event}`));
			await api.slothlet.api.add("extra", TEST_DIRS.API_TEST + "/math");
			await api.slothlet.api.reload("extra");
			await api.shutdown();
			api = null;
			expect(calls.length).toBeGreaterThan(0);
			expect(calls.some((call) => call.source.startsWith("runtime"))).toBe(true);
			expect(calls.filter((call) => call.count !== 1 || !call.hasData)).toEqual([]);
		}, 60000);
	});
}
