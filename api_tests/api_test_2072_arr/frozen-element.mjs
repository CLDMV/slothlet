/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/frozen-element.mjs
 *	@Date: 2026-12-23T05:01:28-08:00 (1798030888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:01:33-08:00 (1798030893)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An array export whose second element is a frozen array holding it (see array-self-reference suites, #2072). */
export const a = [1, 2];
a[2] = Object.freeze([a]);
