/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/cycle/first.mjs
 *	@Date: 2026-10-17T21:32:03-07:00 (1792297923)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:48-07:00 (1792304208)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf in an import cycle with `cycle/second.mjs` (#626).
 * @module api_test_raw_leaf_import.cycle.first
 */
import { guarded, open } from "./second.mjs";

/**
 * Call the other leaf's guarded function.
 * @returns {Promise<string>} The result.
 */
export async function denied() {
	return await guarded();
}

/**
 * Call the other leaf's open function.
 * @returns {Promise<string>} The result.
 */
export async function allowed() {
	return await open();
}

/**
 * A function the other leaf imports back.
 * @returns {string} "first".
 */
export function name() {
	return "first";
}
