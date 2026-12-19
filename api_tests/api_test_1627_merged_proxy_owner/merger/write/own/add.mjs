/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/merger/write/own/add.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T09:39:32-08:00 (1797701972)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Add a key to the data member this module placed under the node, and read it back, as this module: a key the
 * member does not have yet is this module's to add as much as one it has (#1627).
 * @param {string} value - What to write.
 * @returns {string} The read-back value, or `"ERR:<code>"` when the write is refused.
 */
export const add = (value) => {
	try {
		self.owner.store.conn.own.cfg.b = value;
		return self.owner.store.conn.own.cfg.b;
	} catch (error) {
		return `ERR:${error.code ?? error.constructor.name}`;
	}
};
