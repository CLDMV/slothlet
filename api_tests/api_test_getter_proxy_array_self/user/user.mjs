/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_proxy_array_self/user/user.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:38-08:00 (1797814298)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows deny: it puts its own object into `ns`'s arrays and reads it back.
 * @module api_tests/api_test_getter_proxy_array_self/user/user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Put the module's own object into `ns`'s arrays at an index.
 * @param {number} index - The index.
 * @returns {Promise<boolean>} True once put.
 */
export const put = async (index) => {
	self.ns.put(index, { a: "mine" });
	return true;
};

/**
 * Read the member `a` of the object at an index of one of `ns`'s arrays.
 * @param {string} which - `arr` or `parr`.
 * @param {number} index - The index.
 * @returns {Promise<string>} What the member answered, or the code of what the read threw.
 */
export const read = async (which, index) => {
	try {
		return self.ns[which][index].a;
	} catch (error) {
		return error?.code ?? String(error);
	}
};
