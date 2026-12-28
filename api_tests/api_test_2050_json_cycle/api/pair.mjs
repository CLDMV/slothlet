/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/pair.mjs
 *	@Date: 2026-12-27T19:19:29-08:00 (1798427969)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T19:30:00-08:00 (1798428600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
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
