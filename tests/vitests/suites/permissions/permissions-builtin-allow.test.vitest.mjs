/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-builtin-allow.test.vitest.mjs
 *	@Date: 2026-05-19T12:00:00-07:00 (1779217200)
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

describe.each(getMatrixConfigs())("Permissions > Built-in Allow (lockCaller / bind) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("slothlet.pin and slothlet.bind are refused to modules under defaultPolicy deny with no rules", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: { policy: "deny" }
		});

		const global = api.slothlet.permissions.global;
		expect(global.check.access("anyModule", "slothlet.pin")).toBe(false);
		expect(global.check.access("anyModule", "slothlet.bind")).toBe(false);
	});

	it("other slothlet.* routes stay denied under defaultPolicy deny", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: { policy: "deny" }
		});

		const global = api.slothlet.permissions.global;
		// The built-in allows are scoped to pin/bind only — nothing else is carved out.
		expect(global.check.access("anyModule", "slothlet.api.add")).toBe(false);
		expect(global.check.access("anyModule", "slothlet.permissions.control.mode")).toBe(false);
	});

	it("a more specific user deny rule still overrides the built-in pin allow", async () => {
		api = await slothlet({
			...config,
			base: BASE,
			permissions: {
				policy: "deny",
				rules: [{ caller: "untrusted.plugin", target: "slothlet.pin", effect: "deny" }]
			}
		});

		const global = api.slothlet.permissions.global;
		// Exact caller + exact target outranks the built-in `**` → pin allow.
		expect(global.check.access("untrusted.plugin", "slothlet.pin")).toBe(false);
		// Other callers are refused too: pin is the host's by default.
		expect(global.check.access("trusted.module", "slothlet.pin")).toBe(false);
	});
});
