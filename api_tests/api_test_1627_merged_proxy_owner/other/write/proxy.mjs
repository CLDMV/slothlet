/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/other/write/proxy.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:24-08:00 (1798824804)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `value` to another module's own Proxy's `mark` member and read it back, as this module.
 * @param {string} value - What to write.
 * @returns {string} The read-back value, or `"ERR:<code>"` when the write is refused.
 */
export const proxy = (value) => {
	try {
		self.proxyowner.store.conn.mark = value;
		return self.proxyowner.store.conn.mark;
	} catch (error) {
		return `ERR:${error.code ?? error.constructor.name}`;
	}
};
