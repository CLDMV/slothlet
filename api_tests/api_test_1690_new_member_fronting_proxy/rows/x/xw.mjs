/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1690_new_member_fronting_proxy/rows/x/xw.mjs
 *	@Date: 2026-12-19T22:29:24-08:00 (1797748164)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:47:20-08:00 (1797749240)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf of a module that places nothing at `wn`, writing a member of `self.wn`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Set `self.wn[key]` to `value`.
 * @param {string} key - The member written.
 * @param {*} value - The value written.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * write("made", 1); // "done"
 */
export function write(key, value) {
	try {
		self.wn[key] = value;
		return "done";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
