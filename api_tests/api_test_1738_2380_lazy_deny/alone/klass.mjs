/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/alone/klass.mjs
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
 * @fileoverview A module that default-exports a class instance, whose method is the deny target (#2380).
 * @module api_tests/api_test_1738_2380_lazy_deny/alone/klass
 */
class K {
	/**
	 * Answers a fixed string, so a call through `.call()` / `.apply()` is visible by what it returns.
	 * @returns {string} The fixed answer.
	 */
	m() {
		return "k";
	}

	/**
	 * Answers what it was given, and is not denied, so a shifted or dropped argument shows in the answer.
	 * @param {...unknown} values - The arguments.
	 * @returns {string} The arguments it was given.
	 */
	args(...values) {
		return "args:" + values.map(String).join();
	}

	/**
	 * Answers a fixed string, and is not denied: calling it loads the folder for the loaded controls.
	 * @returns {string} The fixed answer.
	 */
	ok() {
		return "warm";
	}
}

/** The instance the rules deny the method of. */
export default new K();
