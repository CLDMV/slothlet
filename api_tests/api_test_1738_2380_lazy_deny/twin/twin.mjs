/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/twin/twin.mjs
 *	@Date: 2026-12-26T21:45:35-08:00 (1798350335)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:45:35-08:00 (1798350335)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that exports a class instance by name, whose method is the deny target (#1738).
 * @module api_tests/api_test_1738_2380_lazy_deny/twin/twin
 */
class Twin {
	/**
	 * Answers the instance itself, so a call's answer identifies the receiver.
	 * @returns {Twin} The instance the call was made on.
	 */
	who() {
		return this;
	}
}

/** The instance the rules deny the method of. */
export const a = new Twin();
