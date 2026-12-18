/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1410_reload_root_change/t.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T07:19:52-08:00 (1797607192)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that arms a timer writing a root member through `self` (#1410).
 * @module api_test_1410_reload_root_change.t
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Arm a timer that writes a root member through `self`. The timer fires about 5 ms after the call, well inside
 * the 60 ms the fixture's `m` leaf waits at its top level, so the write lands while a reload started right after
 * the call is still building.
 *
 * @function arm
 * @returns {string} `"t:armed"`.
 */
export function arm() {
	setTimeout(() => {
		self.duringSelf = 9;
	}, 5);
	return "t:armed";
}
