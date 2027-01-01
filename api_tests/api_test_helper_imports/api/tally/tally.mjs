/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_helper_imports/api/tally/tally.mjs
 *	@Date: 2026-09-28T20:29:31-07:00 (1790652571)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:18-08:00 (1798824978)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview ESM leaf whose state lives in relatively imported helpers (#518).
 * @module api_test_helper_imports.tally
 */
import { bump, chainBump } from "../../lib/state.mjs";
import { nestedBump } from "./__lib/nested.mjs";

/**
 * Bump the shared `lib/state.mjs` counter.
 * @returns {number} The counter after incrementing.
 */
export function count() {
	return bump();
}

/**
 * Bump the counter at the bottom of the two-level helper chain.
 * @returns {number} The counter after incrementing.
 */
export function chain() {
	return chainBump();
}

/**
 * Bump the helper nested inside the api folder.
 * @returns {number} The counter after incrementing.
 */
export function nested() {
	return nestedBump();
}
