/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable/api/other/other.mjs
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:31:07-08:00 (1798083067)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose helper changes an object the data module owns.
 * @module api_tests/api_test_2287_own_variable/api/other/other
 */

import { self } from "@cldmv/slothlet/runtime";
import { swapShared, changeShared } from "../../lib/state.mjs";

/**
 * Change nothing; an outside call into this file.
 * @returns {number} Zero.
 */
export function noop() {
	return 0;
}

/**
 * Replace the data module's `rep` through the helper.
 * @returns {number} Zero.
 */
export function swap() {
	swapShared();
	return 0;
}

/**
 * Change a member inside the data module's `rep` through the helper.
 * @returns {number} Zero.
 */
export function mut() {
	changeShared();
	return 0;
}

/**
 * Change a member of the object inside the data module's class instance, through this module's own `self`.
 * @returns {number} Zero.
 */
export function boxInner() {
	self.data.box.inner.a = 7;
	return 0;
}
