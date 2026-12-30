/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-default-policy-deny.test.vitest.mjs
 *	@Date: 2026-04-14T17:12:34-07:00 (1776211954)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:15-08:00 (1798581135)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Default Policy Deny > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("no rules means all cross-module calls throw PERMISSION_DENIED", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "deny",
				rules: []
			}
		});

		try {
			await api.callers.paymentsCaller.callCharge(100);
			expect.unreachable("Should have thrown PERMISSION_DENIED");
		} catch (err) {
			expect(err.message).toMatch(/PERMISSION_DENIED/);
		}
	});

	it("explicit allow overrides deny default", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "deny",
				rules: [{ caller: "callers.**", target: "payments.**", effect: "allow" }]
			}
		});

		const result = await api.callers.paymentsCaller.callCharge(100);
		expect(result.ok).toBe(true);
	});
});
