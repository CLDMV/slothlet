/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/other/write/own/modify.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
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
 * Write `value` into the data member the merged module placed under the node, and read it back, as this
 * module: the nearest registration answers for the merged module alone, so this module is refused (#1627).
 * @param {string} value - What to write.
 * @returns {string} The read-back value, or `"ERR:<code>"` when the write is refused.
 */
export const modify = (value) => {
	try {
		self.owner.store.conn.own.cfg.a = value;
		return self.owner.store.conn.own.cfg.a;
	} catch (error) {
		return `ERR:${error.code ?? error.constructor.name}`;
	}
};
