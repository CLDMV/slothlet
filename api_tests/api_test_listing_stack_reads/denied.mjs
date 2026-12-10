/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_stack_reads/denied.mjs
 *	@Date: 2026-12-08T13:51:11-08:00 (1796766671)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T13:58:47-08:00 (1796767127)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * A module the rules refuse the members of `big.flat`, for a test that lists the node from inside a
 * module's call.
 * @returns {string[]} The keys the listing answers this module.
 */
export function list() {
	return Object.keys(self.big.flat);
}
