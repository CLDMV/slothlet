/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/held/instanceNamed.mjs
 *	@Date: 2026-12-26T21:59:55-08:00 (1798351195)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:59:55-08:00 (1798351195)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that default-exports a class instance with a named export beside it (#2380).
 * @module api_tests/api_test_1738_2380_lazy_deny/held/instanceNamed
 */
class Held {
	/**
	 * A method of the class, which reads nothing off its receiver.
	 * @returns {string} A fixed answer.
	 */
	m() {
		return "named";
	}
}

/** The instance the module exports. */
export default new Held();

/**
 * The named export beside the instance.
 * @returns {number} A fixed number.
 */
export const extra = () => 1;
