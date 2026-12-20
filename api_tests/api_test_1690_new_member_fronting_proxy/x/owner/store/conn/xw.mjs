/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1690_new_member_fronting_proxy/x/owner/store/conn/xw.mjs
 *	@Date: 2026-12-19T17:29:07-08:00 (1797730147)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:46:49-08:00 (1797731209)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf of a module merged at the api root whose file lands on the node fronting the root module's own Proxy (`self.owner.store.conn.xw`), writing members of that Proxy.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `key` on `self.owner.store.conn`.
 * @param {string} key - The member written.
 * @param {*} value - The value written.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * write("made", 1); // "done"
 */
export function write(key, value) {
	try {
		self.owner.store.conn[key] = value;
		return "done";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
