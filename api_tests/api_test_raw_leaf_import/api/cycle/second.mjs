/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/cycle/second.mjs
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
 * @fileoverview Leaf in an import cycle with `cycle/first.mjs` (#626).
 * @module api_test_raw_leaf_import.cycle.second
 */
import { name } from "./first.mjs";

/**
 * The guarded operation.
 * @returns {string} "guarded".
 */
export function guarded() {
	return "guarded";
}

/**
 * An open operation that calls back into the other leaf.
 * @returns {Promise<string>} The other leaf's name.
 */
export async function open() {
	return `open:${await name()}`;
}
