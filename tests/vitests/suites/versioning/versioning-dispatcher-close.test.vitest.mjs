/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-dispatcher-close.test.vitest.mjs
 *	@Date: 2026-11-30T06:39:10-08:00 (1796049550)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T20:47:52-08:00 (1797223672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Closing a versioned node (#1071).
 * @description
 * A versioned node answers for every version registered at its path, so it lists the union of their members and stays
 * open to new ones: it can't hold the invariants a closed object must keep. `Object.preventExtensions`, `Object.seal`
 * and `Object.freeze` are still refused on it: the closing consults the structure-close gate (the option-off refusal
 * is pinned by `versioning-dispatcher-close-refusal`), and with the gate open the dispatcher's own trap answers
 * `false`, so the host gets the engine's `TypeError` and `Reflect.preventExtensions` answers `false`. The node keeps
 * working afterwards: its keys, descriptors and definitions answer as before.
 * @module tests/vitests/suites/versioning/versioning-dispatcher-close
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_VERSIONED;

/**
 * An api with `auth` registered as v1 (the default) and v2.
 * @param {object} config - The matrix config.
 * @returns {Promise<object>} The api.
 */
async function makeApi(config) {
	const api = await slothlet({ ...config, base: `${BASE}/callers`, api: { mutations: { freeze: true } } });
	await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1", default: true } });
	await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v2" } });
	return api;
}

describe.each(getMatrixConfigs())("Versioning > closing a versioned node > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it.each(["preventExtensions", "seal", "freeze"])("Object.%s is refused, and the node keeps working", async (method) => {
		api = await makeApi(config);
		const keysBefore = Object.keys(api.auth);
		expect(() => Object[method](api.auth)).toThrow(TypeError);
		expect(Reflect.isExtensible(api.auth)).toBe(true);
		expect(Object.keys(api.auth)).toEqual(keysBefore);
		for (const key of keysBefore) expect(() => Object.getOwnPropertyDescriptor(api.auth, key)).not.toThrow();
		expect(Reflect.defineProperty(api.auth, "added", { value: 1, configurable: true, writable: true, enumerable: true })).toBe(true);
		expect(api.auth.added).toBe(1);
	});

	it("Reflect.preventExtensions answers false", async () => {
		api = await makeApi(config);
		expect(Reflect.preventExtensions(api.auth)).toBe(false);
		expect(Reflect.isExtensible(api.auth)).toBe(true);
	});
});
