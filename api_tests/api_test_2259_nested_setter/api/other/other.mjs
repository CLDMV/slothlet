/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2259_nested_setter/api/other/other.mjs
 *	@Date: 2026-12-23T00:44:49-08:00 (1798015489)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:44:49-08:00 (1798015489)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A second module that writes to the `data` module's members through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * A write by another module through its own `self`.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {void}
 */
export function write(name, value) {
	self.data[name].p = value;
}
