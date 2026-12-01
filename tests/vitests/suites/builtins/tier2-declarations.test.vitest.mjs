/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/tier2-declarations.test.vitest.mjs
 *	@Date: 2026-11-30T21:21:14-08:00 (1796102474)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:39:03-08:00 (1796103543)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The registry's tier-2 list is exactly the union of the Part A declarations' `keys`.
 *
 * @description
 * The registry answers `isOriginal` (and never `original`) for every key a Part A declaration wraps; the list it
 * holds is built by hand from the patch helpers, so it is checked against the declarations themselves.
 *
 * Contract (CONTRACTS.md, lanes A and R): `#helpers/builtins-registry` exports `TIER2_KEYS`, a frozen array of frozen
 * `[host, key]` pairs; `src/lib/patches/index.mjs` reaches every declaration (any export shape; a declaration has a
 * string `name` and an array `keys` of `[host, key]` pairs). `event-handler-attributes` finds its hosts at run time
 * and has no static key list, so its declaration's `keys` may be empty and is not expected in `TIER2_KEYS`.
 * @module tests/vitests/suites/builtins/tier2-declarations
 */

import { describe, it, expect } from "vitest";
import { importInternal } from "../../setup/internal-resolve.mjs";

/**
 * Collect declarations from the index module's exports.
 * @param {object} index - The module namespace.
 * @returns {Array<object>} Declarations.
 */
function declarationsOf(index) {
	const found = [];
	const visit = (value, depth) => {
		if (value === null || typeof value !== "object" || depth > 2) return;
		if (typeof value.name === "string" && Array.isArray(value.keys)) {
			found.push(value);
			return;
		}
		for (const item of Array.isArray(value) ? value : Object.values(value)) visit(item, depth + 1);
	};
	for (const value of Object.values(index)) visit(value, 0);
	return found;
}

describe("registry tier-2 list", () => {
	it("equals the union of the declarations' keys", async () => {
		const { TIER2_KEYS } = await import("#helpers/builtins-registry");
		const declarations = declarationsOf(await importInternal("patches/index.mjs"));
		expect(declarations.length).toBeGreaterThan(0);
		const pair = ([host, key]) => `${host} ${String(key)}`;
		const declared = new Set(declarations.flatMap((declaration) => declaration.keys.map(pair)));
		expect(new Set(TIER2_KEYS.map(pair))).toEqual(declared);
	});

	it("holds frozen pairs in a frozen list", async () => {
		const { TIER2_KEYS } = await import("#helpers/builtins-registry");
		expect(Object.isFrozen(TIER2_KEYS)).toBe(true);
		for (const entry of TIER2_KEYS) {
			expect(Object.isFrozen(entry)).toBe(true);
			expect(entry).toHaveLength(2);
		}
	});
});
