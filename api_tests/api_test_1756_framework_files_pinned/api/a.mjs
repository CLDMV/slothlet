/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/a.mjs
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
 * @fileoverview The module the rows call first (#1756): `plain` reads module c through a call of its own, `go` reads
 * it through module b, so a permission walk runs over slothlet's own frames on the way to each.
 *
 * @module api_test_1756_framework_files_pinned.api.a
 */

/**
 * Read module c through a call of this module's own.
 * @returns {Promise<string>} What module c answers.
 * @public
 * @example
 * api.a.plain(); // "c"
 */
export async function plain() {
	return await self.c.read();
}

/**
 * Read module c through module b's own call.
 * @returns {Promise<string>} What module b's call answers.
 * @public
 * @example
 * api.a.go(); // "c"
 */
export async function go() {
	return await self.b.read();
}
