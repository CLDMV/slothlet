/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-control-allow-override.test.vitest.mjs
 *	@Date: 2026-04-14T17:15:56-07:00 (1776212156)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:14-08:00 (1798581134)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Control Allow Override > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("explicit allow rule for trusted module grants access to control", async () => {
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow",
				rules: [{ caller: "callers.**", target: "slothlet.permissions.control.**", effect: "allow" }]
			}
		});

		// The allow rule has higher specificity or later registration than built-in deny
		// control.mode("on"/"off") should be callable
		api.slothlet.permissions.control.mode("off");
		api.slothlet.permissions.control.mode("on");
	});

	it("explicit allow rule permits inter-module control.mode('on') via self.* (callerWrapper path)", async () => {
		// Exact-match allow rule (specificity 3) beats built-in deny (specificity 1).
		// This test exercises the callerWrapper enforcement path in the control functions.
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow",
				rules: [{ caller: "controlCaller.*", target: "slothlet.permissions.control.**", effect: "allow" }]
			}
		});

		// controlCaller.callEnable uses self.* — an inter-module call that has callerWrapper context
		await api.controlCaller.callEnable();
	});

	it("explicit allow rule permits inter-module control.mode('off') via self.* (callerWrapper false-branch)", async () => {
		// Same setup as the enable test — the allow rule (specificity 3) beats built-in deny.
		// Exercises the else (false) branch of `if (!checkAccess(...))` inside control.mode("off"),
		// i.e. the path where checkAccess returns true (access granted) and we do NOT throw.
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			permissions: {
				policy: "allow",
				rules: [{ caller: "controlCaller.*", target: "slothlet.permissions.control.**", effect: "allow" }]
			}
		});

		// controlCaller.callDisable uses self.slothlet.permissions.control.mode("off") — inter-module
		// call with callerWrapper set. checkAccess returns true → !true = false → no throw.
		await api.controlCaller.callDisable();
		// Re-enable so shutdown and subsequent operations work cleanly.
		api.slothlet.permissions.control.mode("on");
	});
});
