/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/held/getters.mjs
 *	@Date: 2026-12-26T21:59:55-08:00 (1798351195)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:38-08:00 (1798824818)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose members are read through getters that count their runs (#2380).
 * @module api_tests/api_test_1738_2380_lazy_deny/held/getters
 */

/** The object the getter in the middle of a chain gives. */
const middle = { m: () => "deep" };

/**
 * Count one run of a getter.
 */
function ran() {
	globalThis.__slothletGetterRuns = (globalThis.__slothletGetterRuns ?? 0) + 1;
}

export default {
	/**
	 * A getter giving a function.
	 * @returns {Function} The function.
	 */
	get f() {
		ran();
		return () => "got";
	},
	/**
	 * A getter in the middle of a chain.
	 * @returns {{m: Function}} The object holding the method.
	 */
	get g() {
		ran();
		return middle;
	},
	/** A member the middle of a chain finds a primitive at. */
	number: 5,
	/** A member the middle of a chain finds nothing at. */
	nothing: undefined
};
