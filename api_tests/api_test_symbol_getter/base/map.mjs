/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/map.mjs
 *	@Date: 2026-12-12T15:57:13-08:00 (1797119833)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:32-08:00 (1797127352)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A Map: its Symbol.toStringTag is a prototype getter that throws on the wrong `this` (#1377). */
export default new Map([
	["a", 1],
	["b", 2]
]);
