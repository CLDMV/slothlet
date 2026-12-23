/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2072_arr_locked/reader.mjs
 *	@Date: 2026-12-23T05:01:28-08:00 (1798030888)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:01:37-08:00 (1798030897)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read `self.frozen.list[2][0].s`, answering the value or the code of what it threw.
 * @returns {string|number} What the read answers.
 */
export function readInner() {
	try {
		return self.frozen.list[2][0].s;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Write `self.frozen.list[2][0].s = 99`, answering `"done"` or the code of what it threw.
 * @returns {string} What the write answers.
 */
export function writeInner() {
	try {
		self.frozen.list[2][0].s = 99;
		return "done";
	} catch (error) {
		return error?.code ?? "threw";
	}
}
