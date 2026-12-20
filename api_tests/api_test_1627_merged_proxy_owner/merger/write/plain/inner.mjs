/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/merger/write/plain/inner.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:48:09-08:00 (1797630489)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `value` to the plain twin's `inner.x` member and read it back, as this module.
 * @param {string} value - What to write.
 * @returns {string} The read-back value, or `"ERR:<code>"` when the write is refused.
 */
export const inner = (value) => {
	try {
		self.owner.store.plain.inner.x = value;
		return self.owner.store.plain.inner.x;
	} catch (error) {
		return `ERR:${error.code ?? error.constructor.name}`;
	}
};
