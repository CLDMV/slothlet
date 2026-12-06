/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/intrinsics-empty-and-revoked.test.vitest.mjs
 *	@Date: 2026-11-29T23:22:59-08:00 (1796023379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:35:11-08:00 (1796024111)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview intrinsics' map walkers for no map, and stringOf for a revoked Proxy function.
 * @module tests/vitests/suites/helpers/intrinsics-empty-and-revoked
 */

import { describe, it, expect } from "vitest";
import { mapKeys, mapEntries, stringOf } from "#helpers/intrinsics";

describe("intrinsics > walking no map", () => {
	it("walks nothing for an absent map", () => {
		expect([...mapKeys(undefined)]).toEqual([]);
		expect([...mapKeys(null)]).toEqual([]);
		expect([...mapEntries(undefined)]).toEqual([]);
		expect([...mapKeys(new Map([["a", 1]]))]).toEqual(["a"]);
	});
});

describe("intrinsics > stringOf a function", () => {
	it("answers a revoked Proxy function as native code, as the language does", () => {
		const { proxy, revoke } = Proxy.revocable(function named() {}, {});
		revoke();
		expect(stringOf(proxy)).toBe("function () { [native code] }");
	});

	it("answers the source of a function that has one", () => {
		expect(stringOf(function named() {})).toBe("function named() {}");
	});
});
