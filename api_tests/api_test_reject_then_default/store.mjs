/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reject_then_default/store.mjs
 *	@Date: 2026-10-09T00:00:00-07:00 (1791529200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:00-08:00 (1798825140)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#571): a default object whose own `then` member would become an api member.
 * The export itself is named `default`, so only the member check can refuse it.
 * @module api_test_reject_then_default.store
 */

export default {
	then() {
		return "unreachable";
	},
	get() {
		return "store.get";
	}
};
