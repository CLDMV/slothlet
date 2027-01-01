/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/pair.mjs
 *	@Date: 2026-12-27T19:19:29-08:00 (1798427969)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:01-08:00 (1798824841)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A default export of two objects that refer to each other (#1995).
 * @module api_test_2050_json_cycle.api.pair
 */
const first = { name: "a" };
const second = { name: "b" };
first.peer = second;
second.peer = first;

export default { first, second };
