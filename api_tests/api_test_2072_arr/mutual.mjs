/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/mutual.mjs
 *	@Date: 2026-12-23T05:03:06-08:00 (1798030986)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:03:08-08:00 (1798030988)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Two array exports that hold each other (see array-self-reference suites, #2072). */
export const a = [1];
export const b = [2];
a.push(b);
b.push(a);
