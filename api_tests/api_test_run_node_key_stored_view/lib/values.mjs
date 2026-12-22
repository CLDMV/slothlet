/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_node_key_stored_view/lib/values.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T00:00:00-08:00 (1797408000)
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
		box: { inner: { n: 1 } }
	};
}

/**
 * What the module's own values hold, as plain data.
 * @param {object} values - The values.
 * @returns {object} Their state.
 */
export function stateOf(values) {
	return {
		box: JSON.stringify(values.box)
	};
}
