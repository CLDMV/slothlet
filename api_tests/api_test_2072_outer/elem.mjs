/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_outer/elem.mjs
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

/** An array whose first element is an object with a member `n` and whose last element leads back to the array. */
export const elem = [{ n: 1 }, 2];
const holder = { up: elem };
elem.push(holder);
