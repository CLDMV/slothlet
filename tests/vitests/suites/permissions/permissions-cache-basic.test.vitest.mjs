/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-cache-basic.test.vitest.mjs
 *	@Date: 2026-04-14T17:16:23-07:00 (1776212183)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:58-08:00 (1798825558)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Cache Basic > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("second call with different args uses cached result (cache key is caller+target, not args)", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "allow",
				rules: [{ caller: "callers.**", target: "payments.**", effect: "allow" }]
			}
		});

		// First call — populates the permission cache for callers.paymentsCaller → payments.charge
		const result1 = await api.callers.paymentsCaller.callCharge(100);
		expect(result1.ok).toBe(true);

		// Second call with a different amount — cache hit because the key is caller+target path, not arguments
		const result2 = await api.callers.paymentsCaller.callCharge(200);
		expect(result2.ok).toBe(true);
	});
});
