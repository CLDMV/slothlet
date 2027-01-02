/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_getter_answer/api/ns/ns.mjs
 *	@Date: 2026-12-19T19:01:48-08:00 (1797735708)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:31-08:00 (1797737611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The self-named class instance whose getters answer a function: `g` on the class's prototype and `gv` on the instance
 * itself, and `go` answers an object holding it. `gswap()` replaces the function they answer, so what a getter answers
 * changes between two reads. The instance's own members are `fn`, `gv`, `n`, `o` and `u`, in that order.
 * @module api_test_instance_member_getter_answer.api.ns.ns
 */

/**
 * The function both getters answer.
 * @type {function(): string}
 */
let current = function () {
	return "g";
};

/**
 * A class instance with a prototype getter and an own getter, both answering a function, and a method that replaces it.
 */
class N {
	/**
	 * Makes the own members in the order a listing of the instance names them: `fn`, the getter `gv`, `n`, `o`, `u`.
	 */
	constructor() {
		this.fn = function () {
			return "fn";
		};
		Object.defineProperty(this, "gv", {
			get() {
				return current;
			},
			enumerable: true,
			configurable: true
		});
		this.n = 1;
		this.o = { x: 1 };
		this.u = undefined;
	}
	/**
	 * The function the instance answers now.
	 * @returns {function(): string} The function.
	 */
	get g() {
		return current;
	}
	/**
	 * An object holding the function the instance answers now.
	 * @returns {{call: function(): string}} The object.
	 */
	get go() {
		return { call: current };
	}
	/**
	 * Put the function back as the module first held it.
	 * @returns {string} "reset".
	 */
	greset() {
		current = function () {
			return "g";
		};
		return "reset";
	}
	/**
	 * Replace the function both getters answer.
	 * @returns {string} "swapped".
	 */
	gswap() {
		current = function () {
			return "g2";
		};
		return "swapped";
	}
}

export default new N();
