/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_generation_drain/base/root.mjs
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
 * @fileoverview A quiet module: its top level starts nothing (#1041).
 */

/**
 * @returns {string} `"root"`.
 * @example
 * noop(); // "root"
 */
export function noop() {
	return "root";
}
