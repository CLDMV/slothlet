/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_merge/base/r/read.mjs
 *	@Date: 2026-12-21T02:49:47-08:00 (1797850187)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:01-08:00 (1798824961)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads the added accessor through `self`, so the read is made by a module and the rules check it.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read `live2` of the box the add put on `h`.
 * @returns {string} What the accessor answers.
 */
export function live2() {
	return self.h.box.live2;
}
