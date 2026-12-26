/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-after-shutdown.test.vitest.mjs
 *	@Date: 2026-11-29T01:46:29-08:00 (1795945589)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T01:56:53-08:00 (1795946213)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A shut-down instance that reloads is loaded again, on every runtime: it answers its api, `diag`, and
 * the calls that need a loaded instance (`api.add`), and it can shut down once more (#1072).
 * @module tests/vitests/suites/lifecycle/reload-after-shutdown
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

for (const { config, name } of getMatrixConfigs()) {
	describe(`reload() after shutdown() - ${name}`, () => {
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

		const load = () =>
			slothlet({
				...config,
				base: TEST_DIRS.API_TEST,
				silent: true,
				diagnostics: true,
				api: { mutations: { add: true, remove: true, reload: true } }
			});

		it("is loaded again: the api, diag and api.add answer", async () => {
			api = await load();
			const before = await api.math.add(1, 2);
			await api.shutdown();
			await api.slothlet.reload();
			expect(await api.math.add(1, 2)).toBe(before);
			expect(() => api.slothlet.diag.api()).not.toThrow();
			await api.slothlet.api.add("extra", TEST_DIRS.API_TEST + "/math");
			expect(api.extra).toBeDefined();
		}, 60000);

		it("can reload again and shut down again", async () => {
			api = await load();
			const before = await api.math.add(4, 5);
			await api.shutdown();
			await api.slothlet.reload();
			await api.slothlet.reload();
			expect(() => api.slothlet.diag.api()).not.toThrow();
			let shutdowns = 0;
			api.slothlet.lifecycle.on("shutdown", () => {
				shutdowns++;
			});
			await api.shutdown();
			expect(shutdowns).toBe(1);
			await expect(api.slothlet.reload()).resolves.toBeDefined();
			expect(await api.math.add(4, 5)).toBe(before);
			expect(() => api.slothlet.diag.api()).not.toThrow();
		}, 60000);
	});
}
