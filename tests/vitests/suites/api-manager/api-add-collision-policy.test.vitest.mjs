/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/api-add-collision-policy.test.vitest.mjs
 *	@Date: 2026-09-20T15:33:32+00:00 (1789918412)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:19-08:00 (1798581019)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview #380 — api.add collisionMode / mutateExisting / recordHistory policy.
 *
 * These are init-time / internal policy, not per-call knobs. Locked by default: passing them to
 * api.add WARNS (was a silent strip) and the override is ignored — but the add still succeeds (a
 * throw could break a live app). Opt in with `api.mutations.allowCollisionOverride: true` to honor
 * them. `forceOverwrite` stays the always-available targeted escape hatch regardless of the flag.
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST;
const ADDDIR = TEST_DIRS.API_TEST_MIXED;

/** Run `fn` and return the codes of the warnings it raised on the instance (per instance, #819). */
async function withCapturedWarnings(api, fn) {
	api.slothlet.warnings.clear();
	try {
		await fn();
		return api.slothlet.warnings.get().map((w) => w.code);
	} finally {
		api.slothlet.warnings.clear();
	}
}

describe.each(getMatrixConfigs())("api.add collision-override policy (#380) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("locked by default: a per-call collisionMode warns and is ignored, but the add still succeeds (no throw)", async () => {
		api = await slothlet({ ...config, diagnostics: true, base: BASE });
		const codes = await withCapturedWarnings(api, () => api.slothlet.api.add("extLocked", ADDDIR, { collision: { mode: "replace" } }));
		expect(api.extLocked).toBeDefined(); // add succeeded despite the ignored override
		expect(codes).toContain("WARNING_COLLISION_OPTION_LOCKED");
	});

	it("mutateExisting and recordHistory are locked the same way", async () => {
		api = await slothlet({ ...config, diagnostics: true, base: BASE });
		const codes = await withCapturedWarnings(api, () =>
			api.slothlet.api.add("extInternal", ADDDIR, { collision: { mutate: true }, replay: false })
		);
		expect(api.extInternal).toBeDefined();
		expect(codes).toContain("WARNING_COLLISION_OPTION_LOCKED");
	});

	it("silent still records the warning, only unprinted (still ignored, still succeeds) (#838)", async () => {
		api = await slothlet({ ...config, diagnostics: true, base: BASE, silent: true });
		const codes = await withCapturedWarnings(api, () => api.slothlet.api.add("extSilent", ADDDIR, { collision: { mode: "replace" } }));
		expect(api.extSilent).toBeDefined();
		expect(codes).toContain("WARNING_COLLISION_OPTION_LOCKED");
	});

	it("unlocked (allowCollisionOverride:true): collisionMode is honored with no warning", async () => {
		api = await slothlet({ ...config, diagnostics: true, base: BASE, api: { collision: { override: true } } });
		const codes = await withCapturedWarnings(api, () => api.slothlet.api.add("extOverride", ADDDIR, { collision: { mode: "replace" } }));
		expect(api.extOverride).toBeDefined();
		expect(codes).not.toContain("WARNING_COLLISION_OPTION_LOCKED");
	});

	it("forceOverwrite is always honored regardless of the flag (never warns)", async () => {
		api = await slothlet({ ...config, diagnostics: true, base: BASE });
		const codes = await withCapturedWarnings(api, () => api.slothlet.api.add("extForce", ADDDIR, { collision: { force: true } }));
		expect(api.extForce).toBeDefined();
		expect(codes).not.toContain("WARNING_COLLISION_OPTION_LOCKED");
	});
});
