/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/held/proxyInstance.mjs
 *	@Date: 2026-12-26T21:59:55-08:00 (1798351195)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:39-08:00 (1798824819)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that default-exports a Proxy of its own over a class instance (#2380).
 * @module api_tests/api_test_1738_2380_lazy_deny/held/proxyInstance
 */
class Held {
	/**
	 * A method of the class, which reads nothing off its receiver.
	 * @returns {string} A fixed answer.
	 */
	m() {
		return "instance";
	}
}

/** The Proxy the module exports. */
export default new Proxy(new Held(), {});
