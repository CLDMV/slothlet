/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-versioning.test.vitest.mjs
 *	@Date: 2026-04-14T17:16:46-07:00 (1776212206)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:39-08:00 (1798581159)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Dynamic api.add > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("checkAccess allows access for dynamically-added module under default allow policy", async () => {
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow"
			}
		});

		await api.slothlet.api.add("payments", `${BASE}/payments`);

		// Verify checkAccess correctly evaluates a dynamically-added module path under default allow policy
		const allowed = api.slothlet.permissions.global.check.access("callers.paymentsCaller", "payments.charge");
		expect(allowed).toBe(true);
	});
});
