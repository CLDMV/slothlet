/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/data-more.mjs
 *	@Date: 2026-12-23T05:01:28-08:00 (1798030888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:01:31-08:00 (1798030891)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The array export #1943's example stringifies, beside another export. */
const a = [1, 2];
a.push(a);
const other = { v: 1 };
export { a, other };
