/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/reload-root-change-in-window.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T07:19:52-08:00 (1797607192)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change made at the api root while a full reload builds is kept, as RELOAD.md promises (#1410).
 *
 * @description
 * `api.slothlet.reload()` keeps what was written at runtime, and a change made while the reload builds is made to
 * the instance and taken by the new copy at the swap (RELOAD.md, "Full reload"). The rows here make that change from
 * the host through `api` (a write before the reload as the control, a write and a delete while it builds) and from
 * module code through `self` (a timer the old generation left behind, firing while the build waits on the fixture's
 * top-level await). The fixture's `m` leaf waits 60 ms at its top level and the timer in `t` fires about 5 ms after
 * `arm()`, so the module write lands strictly inside the build on every config.
 *
 * @module tests/vitests/suites/core/reload-root-change-in-window
 */

import path from "node:path";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_1410_reload_root_change");
const configs = getMatrixConfigs();

for (const { config, name } of configs) {
	describe(`Reload keeps a root change made while it builds - ${name}`, () => {
		let api;

		beforeEach(async () => {
			api = await slothlet({
				...config,
				base: BASE,
				api: {
					mutations: {
						reload: true
					}
				}
			});
		}, 60000);

		afterEach(async () => {
			if (api) {
				await api.shutdown();
				api = null;
			}
		});

		it("keeps a member the host wrote before the reload", async () => {
			api.before = 5;

			await api.slothlet.reload();

			expect(api.before).toBe(5);
		});

		it("keeps a member the host writes while the reload builds", async () => {
			const reloading = api.slothlet.reload();
			api.during = 5;

			await reloading;

			expect(api.during).toBe(5);
		});

		it("keeps a member the host deletes while the reload builds deleted", async () => {
			api.gone = 5;
			const reloading = api.slothlet.reload();
			delete api.gone;

			await reloading;

			expect(api.gone).toBeUndefined();
		});

		it("keeps a member the host writes while the reload is under way", async () => {
			const reloading = api.slothlet.reload();
			await new Promise((resolve) => setTimeout(resolve, 10));
			api.later = 6;

			await reloading;

			expect(api.later).toBe(6);
		});

		it("keeps a member module code writes through self while the reload builds", async () => {
			await api.t.arm();
			await api.slothlet.reload();

			expect(api.duringSelf).toBe(9);
		});
	});
}
