/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-hooks.test.vitest.mjs
 *	@Date: 2026-01-27T22:45:42-08:00 (1769582742)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:19-08:00 (1798825399)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Hot reload hooks functionality coverage using vitest matrix.
 *
 * @description
 * Tests hot reload behavior with hooks enabled, ensuring hook registrations
 * are preserved across reload operations.
 *
 * @module tests/vitests/processed/hot-reload/hot-reload-hooks.test.vitest
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { createApiInstance } from "../../setup/api-instance.mjs";
import { getMathAdd } from "../../setup/instance-of.mjs";

const BASE_DIRS = [
	{ label: "api-test", base: TEST_DIRS.API_TEST },
	{ label: "api-test-mixed", base: TEST_DIRS.API_TEST_MIXED }
];

const HOOKED_HOT_RELOAD_MATRIX = getMatrixConfigs({ hook: { enabled: true } }).flatMap(({ name, config }) =>
	BASE_DIRS.map(({ label, base }) => ({
		name: `${name} | ${label}`,
		config: { ...config, base }
	}))
);

describe.each(HOOKED_HOT_RELOAD_MATRIX)("Hot Reload Hooks - $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("preserves hook registrations across reloads", async () => {
		api = await createApiInstance(config);
		let hookCalled;

		api.slothlet.hook.on(
			"**:before",
			({ path }) => {
				hookCalled = Boolean(path);
			},
			{}
		);

		const mathAdd = getMathAdd(api, config.base);
		await mathAdd?.(1, 2);
		expect(hookCalled).toBe(true); // hook fires before reload (baseline)

		hookCalled = false;
		await api.slothlet.reload();

		const mathAddAfter = getMathAdd(api, config.base);
		await mathAddAfter?.(3, 4);

		expect(hookCalled).toBe(true);
	});
});
