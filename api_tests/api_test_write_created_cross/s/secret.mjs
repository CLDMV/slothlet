/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/s/secret.mjs
 *	@Date: 2026-12-19T13:39:12-08:00 (1797716352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:57:22-08:00 (1797717442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module mounted at `s` whose functions the rules let one module call and not another.
 */

/**
 * One function the rules decide calls of.
 * @returns {string} `"get"`.
 * @example
 * get(); // "get"
 */
export function get() {
	return "get";
}

/**
 * Another function the rules decide calls of.
 * @returns {string} `"held"`.
 * @example
 * held(); // "held"
 */
export function held() {
	return "held";
}
