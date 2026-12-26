/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_standin_call_order/api/beta/ping.mjs
 *	@Date: 2026-12-05T04:18:12-08:00 (1796473092)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T04:39:26-08:00 (1796474366)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Answer "pong", so a second call through a stand-in has something to settle with (see the call-ordering suite).
 * @returns {string} "pong".
 */
export function ping() {
	return "pong";
}
