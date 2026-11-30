/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/versioning/versioning-dispatcher-has-own-keys.test.vitest.mjs
 *	@Date: 2026-11-29T22:53:04-08:00 (1796021584)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:03:59-08:00 (1796022239)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `in` on a versioned path for a key every object answers.
 *
 * @description
 * A versioned path reads as a plain object: `toString` and `hasOwnProperty` are `in` it, as they are in any object,
 * whichever version the call routes to, and a key no version has is not.
 * @module tests/vitests/suites/versioning/versioning-dispatcher-has-own-keys
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = TEST_DIRS.API_TEST_VERSIONED;

describe.each(getMatrixConfigs())("Versioning > `in` on a versioned path > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("answers Object.prototype's members as any object does", async () => {
		api = await slothlet({ ...config, base: `${BASE}/callers` });
		await api.slothlet.api.add("auth", `${BASE}/v1`, { version: { tag: "v1", default: true } });
		await api.slothlet.api.add("auth", `${BASE}/v2`, { version: { tag: "v2" } });

		const plain = {};
		expect("toString" in api.auth).toBe("toString" in plain);
		expect("hasOwnProperty" in api.auth).toBe("hasOwnProperty" in plain);
		expect("noSuchMemberAnywhere" in api.auth).toBe(false);
	});
});
