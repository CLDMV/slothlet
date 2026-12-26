/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/length.mjs
 *	@Date: 2026-12-23T05:03:06-08:00 (1798030986)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:03:07-08:00 (1798030987)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An array export whose length the module changes on demand (see array-self-reference suites, #2072). */
export const list = [1, 2, 3];

/**
 * Set the array's length the way the module's own code does.
 * @param {number} n - The length to set.
 * @returns {void}
 */
export function setLength(n) {
	list.length = n;
}
