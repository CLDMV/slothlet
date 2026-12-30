/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-cache-invalidation.test.vitest.mjs
 *	@Date: 2026-04-14T17:16:36-07:00 (1776212196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:10-08:00 (1798581130)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Cache Invalidation > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("cache clears on rules.add — new rule takes effect immediately", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "allow"
			}
		});

		// First call succeeds (allowed by default)
		const result = await api.callers.paymentsCaller.callCharge(100);
		expect(result.ok).toBe(true);

		// Add deny rule — cache should invalidate
		api.slothlet.permissions.rules.add({ caller: "callers.**", target: "payments.**", effect: "deny" });

		// Next call should be denied (cache was cleared)
		try {
			await api.callers.paymentsCaller.callCharge(100);
			expect.unreachable("Should have thrown PERMISSION_DENIED");
		} catch (err) {
			expect(err.message).toMatch(/PERMISSION_DENIED/);
		}
	});

	it("cache clears on rules.remove", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "allow"
			}
		});

		const ruleId = api.slothlet.permissions.rules.add({ caller: "callers.**", target: "payments.**", effect: "deny" });

		// Denied
		try {
			await api.callers.paymentsCaller.callCharge(100);
			expect.unreachable("Should have thrown PERMISSION_DENIED");
		} catch (err) {
			expect(err.message).toMatch(/PERMISSION_DENIED/);
		}

		// Remove rule — cache should invalidate
		api.slothlet.permissions.rules.remove(ruleId);

		// Now allowed
		const result = await api.callers.paymentsCaller.callCharge(100);
		expect(result.ok).toBe(true);
	});

	it("audit events fire on every call, including cache hits", async () => {
		const denied = [];
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "allow",
				rules: [{ caller: "callers.**", target: "payments.**", effect: "deny" }]
			}
		});

		api.slothlet.lifecycle.on("permission:denied", (payload) => {
			denied.push(payload);
		});

		// First call — cache miss, event fires
		try {
			await api.callers.paymentsCaller.callCharge(100);
		} catch (_) {
			// expected
		}
		expect(denied.length).toBe(1);

		// Second call — cache hit, event must still fire
		try {
			await api.callers.paymentsCaller.callCharge(100);
		} catch (_) {
			// expected
		}
		expect(denied.length).toBe(2);
	});
});
