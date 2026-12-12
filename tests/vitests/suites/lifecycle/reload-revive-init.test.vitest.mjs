/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-revive-init.test.vitest.mjs
 *	@Date: 2026-11-29T14:36:46-08:00 (1795991806)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T14:51:58-08:00 (1795992718)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload that brings back an instance that has shut down emits `init` with `{ instance, restart: false,
 * reload: true }`: its subscribers released what they held at `shutdown`, and the instance answers calls again. A
 * reload of a live instance stays silent, as it always has.
 * @module tests/vitests/suites/lifecycle/reload-revive-init
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

for (const { config, name } of getMatrixConfigs()) {
	describe(`init when reload() brings back a shut-down instance - ${name}`, () => {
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

		/**
		 * Load an instance whose config subscribes to `init` and `shutdown`, recording what each one was handed.
		 * @returns {Promise<{events: Array<[string, object]>}>} The events seen.
		 */
		async function load() {
			const events = [];
			api = await slothlet({
				...config,
				base: TEST_DIRS.API_TEST,
				silent: true,
				api: { mutations: { reload: true } },
				lifecycle: {
					init: (data) => events.push(["init", { ...data }]),
					shutdown: (data) => events.push(["shutdown", { ...data }])
				}
			});
			return { events };
		}

		it("emits init with reload: true when a shut-down instance reloads", async () => {
			const { events } = await load();
			expect(events).toEqual([["init", { instance: expect.any(String), restart: false }]]);
			await api.shutdown();
			events.length = 0;
			await api.slothlet.reload();
			expect(events).toEqual([["init", { instance: api.slothlet.instance.id, restart: false, reload: true }]]);
		}, 60000);

		it("stays silent when a live instance reloads", async () => {
			const { events } = await load();
			events.length = 0;
			await api.slothlet.reload();
			await api.slothlet.reload({ instance: "keep" });
			expect(events).toEqual([]);
		}, 60000);

		it("emits init once per revival, and shutdown before each", async () => {
			const { events } = await load();
			events.length = 0;
			await api.shutdown();
			await api.slothlet.reload();
			await api.shutdown();
			await api.slothlet.reload({ instance: "keep" });
			expect(events.map(([event, data]) => [event, data.reload === true])).toEqual([
				["shutdown", false],
				["init", true],
				["shutdown", false],
				["init", true]
			]);
		}, 60000);
	});
}
