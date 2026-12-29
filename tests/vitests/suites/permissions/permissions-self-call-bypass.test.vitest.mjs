/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-self-call-bypass.test.vitest.mjs
 *	@Date: 2026-04-14T17:12:50-07:00 (1776211970)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:52:35-08:00 (1798581155)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const BASE = TEST_DIRS.API_TEST_PERMISSIONS;

describe.each(getMatrixConfigs())("Permissions > Self-Call Bypass > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("same-module calls always succeed regardless of deny rules", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "deny",
				rules: []
			}
		});

		// self-caller calls its own identity() function via self
		// Even with deny-all, self-calls bypass permissions
		const result = await api.callers.selfCaller.callSelf();
		expect(result.ok).toBe(true);
		expect(result.module).toBe("self-caller");
	});
});
