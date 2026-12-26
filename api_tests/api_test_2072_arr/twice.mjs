/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr/twice.mjs
 *	@Date: 2026-12-23T12:45:00-08:00 (1798058700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:45:00-08:00 (1798058700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** One array exported under two names, holding itself (see array-self-reference suites, #2072). */
export const list = [{ s: 1 }, 2];
list.push(list);
export const same = list;
