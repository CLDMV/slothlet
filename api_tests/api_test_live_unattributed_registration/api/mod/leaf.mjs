/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_unattributed_registration/api/mod/leaf.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module's own leaf (`mod.leaf.ping`) — the proof target of the unresolved
 * resume, and the path the registration test's hook would intercept.
 * @module api_test_live_unattributed_registration.mod.leaf
 */

/**
 * Answer a plain value.
 * @returns {string} `"pong"`.
 */
export function ping() {
	return "pong";
}
