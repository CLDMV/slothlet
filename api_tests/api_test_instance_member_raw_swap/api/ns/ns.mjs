/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_raw_swap/api/ns/ns.mjs
 *	@Date: 2026-12-19T17:14:01-08:00 (1797729241)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:01:19-08:00 (1797732079)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The self-named instance whose `rswap()` replaces its own `fn` field on the instance itself, through the module's own
 * variable, never through the api.
 * @module api_test_instance_member_raw_swap.api.ns.ns
 */

/**
 * The instance, as the module's own variable holds it.
 * @type {R}
 */
let instance;

/**
 * A class instance with a code member held as a field, one held in an object, and a method that replaces the field.
 */
class R {
	fn = function () {
		return "fn";
	};
	hoc = {
		fn() {
			return "hoc";
		}
	};
	/**
	 * Replaces the `fn` field on the instance through the module's own variable.
	 * @returns {string} "swapped".
	 */
	rswap() {
		instance.fn = function () {
			return "fn2";
		};
		return "swapped";
	}
}

instance = new R();

export default instance;
