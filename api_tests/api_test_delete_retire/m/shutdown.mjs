/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_delete_retire/m/shutdown.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The mount's shutdown routine, for the delete and remove rows.
 * @module api_tests/api_test_delete_retire/m/shutdown
 */

/**
 * Note that the routine ran.
 * @returns {void}
 */
export default function shutdown() {
	(globalThis.__slothletDeleteRetireLog ??= []).push("m.shutdown");
}
