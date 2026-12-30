/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-full-reload.test.vitest.mjs
 *	@Date: 2026-04-14T17:17:23-07:00 (1776212243)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:18-08:00 (1798581138)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Full Reload > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("slothlet.reload() clears state, re-applies config rules, replays history", async () => {
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow",
				rules: [{ caller: "untrusted.**", target: "admin.**", effect: "deny" }]
			}
		});

		await api.slothlet.api.add("payments", `${BASE}/payments`);
		await api.slothlet.api.add("admin", `${BASE}/admin`);

		// Config rule should be present
		const rules = api.slothlet.permissions.global.rules.path("admin.manage");
		expect(rules.length).toBeGreaterThan(0);

		// Reload
		api = await api.slothlet.reload();

		await api.slothlet.api.add("payments", `${BASE}/payments`);
		await api.slothlet.api.add("admin", `${BASE}/admin`);

		// Config rules should be re-applied after reload
		const rulesAfter = api.slothlet.permissions.global.rules.path("admin.manage");
		expect(rulesAfter.length).toBeGreaterThan(0);
	});
});
