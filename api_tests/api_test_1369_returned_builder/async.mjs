/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/async.mjs
 *	@Date: 2026-12-18T05:48:00-08:00 (1797601680)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:02:23-08:00 (1798225343)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `async` leaf, for the control row.
 * @param {*} value - The value to resolve with.
 * @returns {Promise<*>} The promise.
 * @public
 * @example
 * await api.async.leaf(2); // 2
 */
export async function leaf(value) {
	return value;
}
