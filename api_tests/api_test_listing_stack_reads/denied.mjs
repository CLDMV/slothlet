/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_listing_stack_reads/denied.mjs
 *	@Date: 2026-12-08T13:15:23-08:00 (1796764523)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T19:22:16-08:00 (1796872936)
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
