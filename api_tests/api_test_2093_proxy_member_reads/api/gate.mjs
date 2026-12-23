/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/api/gate.mjs
 *	@Date: 2026-12-22T21:08:24-08:00 (1798002504)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T22:55:47-08:00 (1798008947)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The relay the ceiling rows run through: a module that calls a callback the host supplies with the
 * module's own Proxy node as the argument, so the callback runs as the host with this module's leaf as its ceiling
 * (#2093).
 * @module api_test_2093_proxy_member_reads/api/gate
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Call `fn` with the module's own Proxy node.
 * @param {Function} fn - The callback the caller supplies.
 * @returns {*} What the callback answered.
 */
export function relay(fn) {
	return fn(self.rpx);
}
