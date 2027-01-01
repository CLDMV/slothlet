/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_result_members/circle/circle.mjs
 *	@Date: 2026-12-25T23:27:51-08:00 (1798270071)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:20-08:00 (1798825160)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** An array one of whose elements leads back to it. */
export const loop = ["L0", "L1", { a: 1 }];
loop[2].up = loop;
