/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_generation_drain/quiet/hold.mjs
 *	@Date: 2026-12-06T22:15:15-08:00 (1796624115)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:09-08:00 (1798825149)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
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
