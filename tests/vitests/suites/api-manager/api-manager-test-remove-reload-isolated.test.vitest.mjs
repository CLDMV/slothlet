/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-manager-test-remove-reload-isolated.test.vitest.mjs
 *	@Date: 2026-01-27T22:45:42-08:00 (1769582742)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:23-08:00 (1798825403)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * Isolated test for "does not restore removed APIs after reload"
 * Uses the SAME MATRIX as hot-reload-basic to reproduce the issue
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach } from "vitest";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { createApiInstance } from "../../setup/api-instance.mjs";

const BASE_DIRS = [
	{ label: "api-test", base: TEST_DIRS.API_TEST },
	{ label: "api-test-mixed", base: TEST_DIRS.API_TEST_MIXED }
];

const HOT_RELOAD_MATRIX = getMatrixConfigs({}).flatMap(({ name, config }) =>
	BASE_DIRS.map(({ label, base }) => ({
		name: `${name} | ${label}`,
		config: { ...config, base }
	}))
);

describe.each(HOT_RELOAD_MATRIX)("Isolated: does not restore removed APIs - $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
		// Allow any pending module operations to complete
		await new Promise((resolve) => setTimeout(resolve, 100));
	});

	it("should not restore removed APIs after reload", async () => {
		api = await createApiInstance(config);
		await api.slothlet.api.add("extra", TEST_DIRS.API_TEST_MIXED, { id: "test-module" });
		expect(api.extra?.mathCjs).toBeTypeOf("object");

		await api.slothlet.api.remove("test-module");
		expect(api.extra).toBeUndefined();

		await api.slothlet.reload();
		expect(api.extra).toBeUndefined();
	});
});
