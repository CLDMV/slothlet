/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_standin_call_order/api/alpha/boom.mjs
 *	@Date: 2026-12-05T04:18:12-08:00 (1796473092)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:43-08:00 (1798825243)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Throw, so a call through a stand-in can be seen rejecting (see the call-ordering suite).
 * @throws {Error} Always.
 */
export function boom() {
	throw new Error("boom");
}
