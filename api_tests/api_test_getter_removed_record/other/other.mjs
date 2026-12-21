/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_removed_record/other/other.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:39-08:00 (1797814299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no rule names, which reads the members of `ns` and `ns2`.
 * @module api_tests/api_test_getter_removed_record/other/other
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a member of a module, without calling it.
 * @param {string} mount - The module.
 * @param {string} key - The member.
 * @returns {string} `read`, or the code of what the read threw.
 */
export const read = (mount, key) => {
	try {
		void self[mount][key];
		return "read";
	} catch (error) {
		return error?.code ?? String(error);
	}
};
