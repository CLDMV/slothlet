/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable/api/reader/reader.mjs
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:30:00-08:00 (1798057800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads the data module through its own `self`.
 * @module api_tests/api_test_2287_own_variable/api/reader/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read the data module's count.
 * @returns {number} The count.
 */
export function count() {
	return self.data.acc.count;
}
