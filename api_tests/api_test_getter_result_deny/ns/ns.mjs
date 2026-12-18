/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_result_deny/ns/ns.mjs
 *	@Date: 2026-12-18T00:50:10-08:00 (1797583810)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:11:00-08:00 (1797585060)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose getter returns an object a rule on the getter's path must protect, beside the same
 * shape stored as a data member for the comparison.
 * @module api_tests/api_test_getter_result_deny/ns/ns
 */

/** The default export: a getter `n` answering a fresh object each read, and the same shape stored as data `d`. */
export default {
	get n() {
		return {
			s: "value",
			fn() {
				return 1;
			}
		};
	},
	d: {
		s: "value",
		fn() {
			return 1;
		}
	}
};
