/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/pushed.mjs
 *	@Date: 2026-12-23T00:44:59-08:00 (1798015499)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T04:33:46-08:00 (1798115626)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An array export the host pushes onto, read back from the module's own array (see array-self-reference suites, #2072). */
export const list = [1, 2];

/**
 * Whether the array's last element is the module's own array.
 * @returns {boolean} True when the stored element is the raw array.
 */
export function lastIsOwn() {
	return list[list.length - 1] === list;
}
