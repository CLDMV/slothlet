/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-conflict.test.vitest.mjs
 *	@Date: 2026-04-01T22:44:20-07:00 (1775108660)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:53:25-08:00 (1798581205)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Version conflict — registering the same version tag twice
 * should throw VERSION_REGISTER_DUPLICATE. Also covers the empty-root guard
 * (api-manager L~1400-1401): a versioned add with an empty-string path must
 * throw API_PATH_INVALID.
 *
 * @module tests/vitests/suites/versioning/versioning-conflict
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { MODULE_ID_SEPARATOR } from "#handlers/metadata";

const BASE = TEST_DIRS.API_TEST_VERSIONED;

describe.each(getMatrixConfigs())("Versioning > Conflict > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("throws VERSION_REGISTER_DUPLICATE when registering same version twice", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1" } });

		// Second registration of same version tag should throw
		await withSuppressedSlothletErrorOutput(async () => {
			await expect(api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1" } })).rejects.toThrow();
		});
	});

	it("throws VERSION_TAG_INVALID for non-string version", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		await withSuppressedSlothletErrorOutput(async () => {
			await expect(api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: 123 } })).rejects.toThrow();
		});
	});

	it.each(["then", "slothlet", "__proto__", "constructor", "prototype"])(
		"refuses the version tag %s, which no api path segment may hold",
		async (version) => {
			api = await slothlet({ ...config, base: `${BASE}/callers` });
			const keysBefore = Object.keys(api);

			await withSuppressedSlothletErrorOutput(async () => {
				await expect(api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: version } })).rejects.toThrow("API_PATH_INVALID");
			});
			expect(Object.keys(api)).toEqual(keysBefore);
			expect(api.then).toBeUndefined();
		}
	);

	it.each([{}, { id: "auth-module" }])("refuses a version tag holding the reserved moduleID separator (options %o)", async (options) => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });
		const keysBefore = Object.keys(api);

		await withSuppressedSlothletErrorOutput(async () => {
			await expect(
				api.slothlet.api.add("auth", `${BASE}/v1`, { ...options, version: { tag: `v${MODULE_ID_SEPARATOR}x` } })
			).rejects.toThrow("API_PATH_INVALID");
		});
		expect(Object.keys(api)).toEqual(keysBefore);
	});

	it("throws VERSION_DISPATCHER_INVALID for non-string non-function versionDispatcher", async () => {
		// api is intentionally not assigned; slothlet rejects before creating an instance
		await withSuppressedSlothletErrorOutput(async () => {
			await expect(slothlet({ ...config, base: `${BASE}/callers`, versioning: { dispatcher: 42 } })).rejects.toThrow();
		});
	});

	it("throws API_PATH_INVALID when versioned add uses empty-string root path", async () => {
		// Covers api-manager L~1400-1401: the empty-root guard fires when versionConfig.version
		// is set but normalizedPath is "" — VersionManager would otherwise build a broken
		// "v1." versionedPath and mount the dispatcher at api[""].
		api = await slothlet({ ...config, base: `${BASE}/callers` });

		await withSuppressedSlothletErrorOutput(async () => {
			await expect(api.slothlet.api.add("", `${BASE}/v1`, { version: { tag: "v1" } })).rejects.toMatchObject({
				code: "API_PATH_INVALID"
			});
		});
	});
});
