/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-control-deny-default.test.vitest.mjs
 *	@Date: 2026-04-14T17:15:46-07:00 (1776212146)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:14-08:00 (1798581134)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Control Deny Default > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("built-in deny rule on slothlet.permissions.control.** blocks enable/disable by default", async () => {
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow"
			}
		});

		// The built-in deny rule should exist for control.**
		const rules = api.slothlet.permissions.global.rules.path("slothlet.permissions.control.mode");
		const builtinDeny = rules.find((r) => r.caller === "**" && r.effect === "deny" && r.target === "slothlet.permissions.control.**");
		expect(builtinDeny).toBeDefined();
	});

	it("built-in deny blocks inter-module call to control.mode('on') even when permissions are globally disabled", async () => {
		// permissions.enabled: false means checkAccess() normally short-circuits to true,
		// but control.** is carved out — the built-in deny still fires for callerWrapper calls.
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: { policy: "allow", mode: false }
		});

		await withSuppressedSlothletErrorOutput(async () => {
			try {
				await api.controlCaller.callEnable();
				expect.unreachable("Should have thrown PERMISSION_DENIED");
			} catch (err) {
				expect(err.message).toContain("PERMISSION_DENIED");
			}
		});
	});

	it("built-in deny blocks inter-module call to control.mode('off') even when permissions are globally disabled", async () => {
		// Mirrors the enable() test — the disable() enforcement path in api_builder is separate code.
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: { policy: "allow", mode: false }
		});

		await withSuppressedSlothletErrorOutput(async () => {
			try {
				await api.controlCaller.callDisable();
				expect.unreachable("Should have thrown PERMISSION_DENIED");
			} catch (err) {
				expect(err.message).toContain("PERMISSION_DENIED");
			}
		});
	});

	it("explicit allow rule for control.** permits inter-module enable() even when system is disabled", async () => {
		// An allow rule with exact caller match scores higher specificity than the built-in
		// deny (exact=3 > multi-glob=1), so it wins and the call goes through.
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow",
				mode: false,
				rules: [{ caller: "controlCaller.*", target: "slothlet.permissions.control.**", effect: "allow" }]
			}
		});

		// Must not throw — explicit allow wins over built-in deny
		await api.controlCaller.callEnable();
	});
});
