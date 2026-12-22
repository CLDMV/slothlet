/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node_reference/lib/values.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Values the fixture's modules hold, made fresh per instance, and the plain state the tests compare.
 * @module api_tests/api_test_run_stored_node_reference/lib/values
 */

/**
 * A class whose instance the twin module holds as a node: a prototype method and own data members.
 */
class Twin {
	/**
	 * Make an instance with its starting members.
	 */
	constructor() {
		this.store = 1;
		this.inner = { n: 1 };
	}

	/**
	 * Answer the instance the call was made on.
	 * @returns {Twin} The instance.
	 */
	who() {
		return this;
	}
}

/**
 * Make the values one instance of the fixture holds.
 * @returns {{box: {inner: {n: number}}, a: Twin}} The values.
 */
export function makeValues() {
	return {
		box: { inner: { n: 1 } },
		a: new Twin()
	};
}

/**
 * The plain state of the values, for comparing.
 * @param {{box: object, a: Twin}} values - The values.
 * @returns {{box: string, a: string}} The state.
 */
export function stateOf(values) {
	return {
		box: JSON.stringify(values.box),
		a: JSON.stringify({ store: values.a.store, inner: values.a.inner, top: values.a.top })
	};
}
