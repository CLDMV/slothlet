/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_getter_plain_edge/lib/values.mjs
 *	@Date: 2026-12-03T04:38:00-08:00 (1796301480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T04:38:00-08:00 (1796301480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The objects the fixture's getters answer, and reads of what they hold. Held outside the api tree, where
 * the modules that share them import them from.
 */

export const shared = { n: 1 };
export const sharedList = ["a", "b"];

/**
 * What the plain object the `obj` getter answers holds now.
 * @returns {number} Its `n`.
 */
export function readShared() {
	return shared.n;
}

/**
 * How long the array the `list` getter answers is now.
 * @returns {number} Its length.
 */
export function readListLength() {
	return sharedList.length;
}
