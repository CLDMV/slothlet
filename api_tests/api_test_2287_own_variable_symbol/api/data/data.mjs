/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_symbol/api/data/data.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T12:57:20-08:00 (1798405040)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps a function under a symbol key of its own object and changes it through its own
 * variable, for the rows where a rule refuses a caller that function (#2287).
 * @module api_tests/api_test_2287_own_variable_symbol/api/data/data
 */

const S = Symbol.for("slothlet.test.2287.symbol");

export const o = { [S]: () => "f1" };

/**
 * Change the function under the symbol key through the module's own variable.
 * @param {number} n - The number to fold into the new function's answer.
 * @returns {number} The number, for the caller's convenience.
 */
export function set(n) {
	o[S] = () => "f" + n;
	return n;
}

export const noop = () => 0;
