/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_suspended_walk_planted/api/c/c.mjs
 *	@Date: 2026-12-08T03:28:26-08:00 (1796729306)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T03:28:45-08:00 (1796729325)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The kept path the planted code reads while the callee is suspended, and that the callee's own code
 * reaches in the control leg.
 *
 * @module api_tests/api_test_suspended_walk_planted/api/c/c
 */

/**
 * The path's answer.
 * @returns {string} A fixed value the control leg asserts.
 */
export function probe() {
	return "reached";
}
