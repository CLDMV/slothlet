/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_self_key_stored_node/lib/values.mjs
 *	@Date: 2026-12-21T20:56:47-08:00 (1797915407)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T04:21:09-08:00 (1797423669)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The instance the `twin` module exports, made fresh on each call, and a plain-JS twin of it the tests
 * read the expected answers from.
 */

class Twin {
	constructor() {
		this.store = 1;
		this.inner = { n: 1 };
	}
	who() {
		return this;
	}
}

/**
 * Make a fresh set of the module's values.
 * @returns {object} The values.
 */
export function makeValues() {
	return {
		a: new Twin()
	};
}

/**
 * What the module's own values hold, as plain data.
 * @param {object} values - The values.
 * @returns {object} Their state.
 */
export function stateOf(values) {
	return {
		store: values.a.store,
		inner: JSON.stringify(values.a.inner)
	};
}
