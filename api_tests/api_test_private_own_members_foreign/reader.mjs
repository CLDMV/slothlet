/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_private_own_members_foreign/reader.mjs
 *	@Date: 2026-12-14T01:21:30-08:00 (1797240090)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T01:26:35-08:00 (1797240395)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module that does not own `m.def`: it reads the private member of another module's node.
 * @module api_test_private_own_members_foreign.reader
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read another module's private member.
 * @returns {number} The private member.
 */
export function foreignV() {
	return self.m.def._v;
}
