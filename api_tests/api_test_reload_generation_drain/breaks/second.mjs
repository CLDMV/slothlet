/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_generation_drain/breaks/second.mjs
 *	@Date: 2026-12-06T22:14:28-08:00 (1796624068)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T22:18:43-08:00 (1796624323)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose second evaluation throws, so a reload of it fails while the first load passed (#1041).
 */

if (globalThis.__s1041drainLoadedOnce === true) {
	throw new Error("second evaluation");
}
globalThis.__s1041drainLoadedOnce = true;

/**
 * @returns {string} `"first"`.
 * @example
 * which(); // "first"
 */
export function which() {
	return "first";
}
