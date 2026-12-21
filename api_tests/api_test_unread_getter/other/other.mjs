/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/other/other.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:57:42-08:00 (1797814662)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no rule names, which reads the members of the getters' module and its data twin.
 * @module api_tests/api_test_unread_getter/other/other
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a member of a mount, without calling it.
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

/**
 * Read a member of a mount by its path, without calling any getter on the way but the path's own.
 * @param {string} mount - The module.
 * @param {string} path - The member's path below the mount, dot-separated.
 * @returns {string} `read`, or the code of what the read threw.
 */
export const readPath = (mount, path) => {
	try {
		let at = self[mount];
		for (const segment of path.split(".")) at = at[segment];
		return "read";
	} catch (error) {
		return error?.code ?? String(error);
	}
};
