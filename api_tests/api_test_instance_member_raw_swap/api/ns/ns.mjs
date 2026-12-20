/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_raw_swap/api/ns/ns.mjs
 *	@Date: 2026-12-19T17:14:01-08:00 (1797729241)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:29-08:00 (1797737609)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The self-named instance whose `rswap()` replaces its own `fn` field (and the member it holds under a symbol) on the
 * instance itself, through the module's own variable, never through the api; `rreset()` puts them back the same way.
 * @module api_test_instance_member_raw_swap.api.ns.ns
 */

/**
 * The key of the code member the instance holds under a symbol.
 * @type {symbol}
 */
const SYM = Symbol.for("slothlet.test.instance-member-raw-swap.sym");

/**
 * The instance, as the module's own variable holds it.
 * @type {R}
 */
let instance;

/**
 * A class instance with a code member held as a field, one held under a symbol, one held in an object, a method that
 * replaces the first two and one that puts them back.
 */
class R {
	fn = function () {
		return "fn";
	};
	[SYM] = function () {
		return "sym";
	};
	hoc = {
		fn() {
			return "hoc";
		}
	};
	/**
	 * Replaces the `fn` field and the symbol-keyed member on the instance through the module's own variable.
	 * @returns {string} "swapped".
	 */
	rswap() {
		instance.fn = function () {
			return "fn2";
		};
		instance[SYM] = function () {
			return "sym2";
		};
		return "swapped";
	}
	/**
	 * Puts the `fn` field and the symbol-keyed member back as the instance first held them, through the module's own variable.
	 * @returns {string} "reset".
	 */
	rreset() {
		instance.fn = function () {
			return "fn";
		};
		instance[SYM] = function () {
			return "sym";
		};
		return "reset";
	}
}

instance = new R();

export default instance;
