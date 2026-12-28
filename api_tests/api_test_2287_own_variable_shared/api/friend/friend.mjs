/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_shared/api/friend/friend.mjs
 *	@Date: 2026-12-25T17:48:30-08:00 (1798249710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:04:30-08:00 (1798272270)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that calls the data file's functions through its own `self`.
 * @module api_tests/api_test_2287_own_variable_shared/api/friend/friend
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Call the method the class instance inherits.
 * @returns {number} What it answers.
 */
export function meth() {
	return self.data.box.meth();
}

/**
 * Call the object's function.
 * @returns {number} What it answers.
 */
export function arrow() {
	return self.data.acc.arrow();
}
