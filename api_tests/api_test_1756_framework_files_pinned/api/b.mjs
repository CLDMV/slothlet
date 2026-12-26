/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/b.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:11:33-08:00 (1797844293)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @fileoverview The module between a and c (#1756): its call reads module c, so a call of a's runs over two modules
 * and the walk over slothlet's own frames twice.
 *
 * @module api_test_1756_framework_files_pinned.api.b
 */

/**
 * Read module c through a call of this module's own.
 * @returns {Promise<string>} What module c answers.
 * @public
 * @example
 * api.b.read(); // "c"
 */
export async function read() {
	return await self.c.read();
}
