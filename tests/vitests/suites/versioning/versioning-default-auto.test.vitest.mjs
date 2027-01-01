/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-default-auto.test.vitest.mjs
 *	@Date: 2026-04-01T22:41:55-07:00 (1775108515)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:52-08:00 (1798825672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Default version auto-selection — no explicit default set,
 * semver algorithm should pick the highest version.
 *
 * @module tests/vitests/suites/versioning/versioning-default-auto
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_VERSIONED;

describe.each(getMatrixConfigs())("Versioning > Default Auto > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("selects v2 as default when no explicit default is set (v2 > v1)", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		// Register v1 first, then v2 — neither marked as default
		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1" } });
		await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v2" } });

		const info = api.slothlet.versioning.list("auth");
		expect(info.default).toBe("v2");
	});

	it("unversioned caller uses auto-selected default (highest version)", async () => {
		api = await slothlet({
			...config,
			base: `${BASE}/callers`,
			versioning: {
				dispatcher: () => null
			}
			// always fall through to default
		});

		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1" } });
		await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v2" } });

		// Should route to v2 (auto-selected default)
		const result = api.unversionedCaller.callLogin("testUser");
		expect(result.version).toBe("v2");
	});

	it("handles numeric prefix versions — picks highest", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1" } });
		await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v8" } });

		const info = api.slothlet.versioning.list("auth");
		// v8 > v1 numerically
		expect(info.default).toBe("v8");
	});

	it("semver tiebreak: stable tag wins over pre-release tag with same numeric parts", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		// "2.0.0" and "2.0.0-alpha" normalise to the same [2,0,0] tuple.
		// Tiebreak (aSuffix - bSuffix) should prefer "2.0.0" (stable, no suffix) over "2.0.0-alpha".
		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "2.0.0-alpha" } });
		await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "2.0.0" } });

		const info = api.slothlet.versioning.list("auth");
		expect(info.default).toBe("2.0.0");
	});

	it("mounts a dotted version tag as one segment and dispatches the logical path to it", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "1.0.0" } });
		await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "2.0.0" } });

		// The tag is a single segment: api["2.0.0"].auth, never api["2"]["0"]["0"].auth.
		expect(Object.keys(api)).toEqual(expect.arrayContaining(["1.0.0", "2.0.0", "auth"]));
		expect(api["2"]).toBeUndefined();
		expect(await api["1.0.0"].auth.login("alice")).toMatchObject({ version: "v1", user: "alice" });
		expect(await api["2.0.0"].auth.login("alice")).toMatchObject({ version: "v2", user: "alice" });
		// The logical path dispatches to the default, the highest tag.
		expect(await api.auth.login("alice")).toMatchObject({ version: "v2", user: "alice" });
	});
});
