/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_eventtarget_in_flight/api/ping.mjs
 *	@Date: 2026-11-29T02:27:06-08:00 (1795948026)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T02:34:49-08:00 (1795948489)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One leaf, so the probe has an instance to load and shut down.
 * @module api_test_eventtarget_in_flight.ping
 */

/**
 * Answers "pong".
 * @returns {string} "pong".
 */
export function ping() {
	return "pong";
}
