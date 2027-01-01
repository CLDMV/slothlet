/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_helper_imports/lib/chain/level1.mjs
 *	@Date: 2026-09-28T20:29:31-07:00 (1790652571)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:18-08:00 (1798824978)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview First link of a two-level helper chain (#518).
 * @module api_test_helper_imports.lib.chain.level1
 * @internal
 */
import { level2Bump } from "./level2.mjs";

/**
 * Forward to the second link.
 * @returns {number} The level-2 counter after incrementing.
 */
export function level1Bump() {
	return level2Bump();
}
