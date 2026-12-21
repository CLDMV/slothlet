/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1772_root_key_reload/writer/wr.mjs
 *	@Date: 2026-12-21T14:26:31-08:00 (1797891991)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:31:20-08:00 (1797892280)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that writes the top-level key `wn`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `self.wn`.
 * @param {*} value - The value written.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * go({ v: 9 }); // "done"
 */
export function go(value) {
	try {
		self.wn = value;
		return "done";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
