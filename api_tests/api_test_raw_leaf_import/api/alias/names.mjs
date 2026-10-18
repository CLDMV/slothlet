/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/alias/names.mjs
 *	@Date: 2026-10-18T00:41:03-07:00 (1792309263)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:30-07:00 (1792310370)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf exporting one function under three names (#626).
 * @module api_test_raw_leaf_import.alias.names
 */

/**
 * The guarded operation, exported as `aliased`, `default` and `other`.
 * @returns {string} "aliased".
 */
export function aliased() {
	return "aliased";
}

export default aliased;

/**
 * The same function under another name.
 * @type {Function}
 */
export const other = aliased;
