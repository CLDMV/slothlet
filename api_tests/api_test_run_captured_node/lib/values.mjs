/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_captured_node/lib/values.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T20:11:06-08:00 (1796962266)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the `data` module exports, made fresh on each call, and a plain-JS twin of them the tests
 * read the expected answers from.
 */

/**
 * Make a fresh set of the module's values.
 * @returns {object} The values.
 */
export function makeValues() {
	return {
		obj2: { a: 1 }
	};
}

/**
 * What the module's own values hold, as plain data.
 * @param {object} values - The values.
 * @returns {object} Their state.
 */
export function stateOf(values) {
	return {
		obj2: JSON.stringify(values.obj2)
	};
}
