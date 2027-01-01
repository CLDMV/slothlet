/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-audit-denied.test.vitest.mjs
 *	@Date: 2026-04-14T17:20:12-07:00 (1776212412)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:57-08:00 (1798825557)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Audit Denied > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("permission:denied lifecycle event emits on every denial", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "allow",
				audit: true,
				rules: [{ caller: "callers.untrustedCaller.**", target: "admin.**", effect: "deny" }]
			}
		});

		const deniedEvents = [];
		api.slothlet.lifecycle.on("permission:denied", (data) => {
			deniedEvents.push(data);
		});

		try {
			await api.callers.untrustedCaller.callAdmin();
		} catch {
			// expected
		}

		expect(deniedEvents.length).toBeGreaterThan(0);
		expect(deniedEvents[0]).toHaveProperty("caller");
		expect(deniedEvents[0]).toHaveProperty("target");
	});
});
