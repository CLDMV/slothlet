/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/lib/shared.mjs
 *	@Date: 2026-10-17T21:13:05-07:00 (1792296785)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:49-07:00 (1792304209)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Helper outside the api folder holding state shared by the leaves that import it (#626).
 * @module api_test_raw_leaf_import.lib.shared
 * @internal
 */
let current = 0;

/**
 * Increment the shared value.
 * @returns {number} The value after incrementing.
 */
export function bump() {
	return ++current;
}

/**
 * The shared value.
 * @returns {number} The value.
 */
export function value() {
	return current;
}
