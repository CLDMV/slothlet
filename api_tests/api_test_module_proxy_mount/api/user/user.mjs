/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_mount/api/user/user.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:46-08:00 (1797740926)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that reads the Proxy node.
 * @module api_test_module_proxy_mount.api.user.user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read `pm.o.deep.x`.
 * @returns {Promise<string>} What the read answers.
 */
export async function read() {
	const node = await self.pm;
	return node.o.deep.x;
}
