/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/pairdef.mjs
 *	@Date: 2026-12-25T17:37:36-08:00 (1798249056)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T17:37:36-08:00 (1798249056)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A default export of two objects that refer to each other (#1995).
 * @module api_test_2050_json_cycle.api.pairdef
 */
const first = { name: "first" };
const second = { name: "second" };
first.other = second;
second.other = first;

export default { first, second };
