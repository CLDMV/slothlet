/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1690_new_member_fronting_proxy/topp/pw.mjs
 *	@Date: 2026-12-19T18:37:55-08:00 (1797734275)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:48:56-08:00 (1797734936)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf of the module whose primitive `wn` lost the merge to the namespace there, writing members of that namespace.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `key` on `self.wn`.
 * @param {string} key - The member written.
 * @param {*} value - The value written.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * write("m", 1); // "done"
 */
export function write(key, value) {
	try {
		self.wn[key] = value;
		return "done";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
