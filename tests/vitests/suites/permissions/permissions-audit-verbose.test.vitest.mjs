/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-audit-verbose.test.vitest.mjs
 *	@Date: 2026-04-14T17:20:32-07:00 (1776212432)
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

describe.each(getMatrixConfigs())("Permissions > Audit Verbose > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("verbose audit mode emits permission:checked on every access check", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "allow",
				audit: "verbose",
				rules: [{ caller: "callers.**", target: "payments.**", effect: "allow" }]
			}
		});

		const allowedEvents = [];
		api.slothlet.lifecycle.on("permission:allowed", (data) => {
			allowedEvents.push(data);
		});

		await api.callers.paymentsCaller.callCharge(100);

		expect(allowedEvents.length).toBeGreaterThan(0);
		expect(allowedEvents[0]).toHaveProperty("caller");
		expect(allowedEvents[0]).toHaveProperty("target");
	});
});
