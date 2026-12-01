/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_class_view/victim/v.mjs
 *	@Date: 2026-11-30T20:42:28-08:00 (1796100148)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T01:45:31-08:00 (1796118331)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Classes a run constructs through `self`, and checks made inside the file that defines them.
 * @module api_test_run_class_view.victim.v
 */

/** A class whose prototype a run writes. */
export class Account {
	constructor() {
		this.n = 1;
	}

	/**
	 * @returns {number} The balance.
	 */
	balance() {
		return 100;
	}

	/**
	 * @returns {*} The tag the instance reads.
	 */
	describe() {
		return this.tag;
	}
}

/** A class with a `#private` field. */
export class Vault {
	#secret = 7;
	#box = {
		v: 1,
		fn() {
			return 1;
		}
	};

	constructor() {
		this.n = 1;
	}

	/**
	 * @returns {number} The private field.
	 */
	reveal() {
		return this.#secret;
	}

	/**
	 * @returns {number} The public count the instance reads.
	 */
	count() {
		return this.n;
	}

	/**
	 * @returns {Vault} The instance.
	 */
	me() {
		return this;
	}

	/**
	 * @returns {object} An object the instance holds privately.
	 */
	box() {
		return this.#box;
	}
}

/**
 * Whether `x` is an `Account`, checked in the file that defines the class.
 * @param {*} x - The value.
 * @returns {boolean} The answer.
 */
export function isAccount(x) {
	return x instanceof Account;
}

/**
 * Whether `x` inherits from `Account.prototype` itself, checked in the file that defines the class.
 * @param {*} x - The value.
 * @returns {boolean} The answer.
 */
export function protoIsAccounts(x) {
	return Object.getPrototypeOf(x) === Account.prototype;
}

/**
 * The tag `x` reads, read by the class's own module.
 * @param {*} x - The value.
 * @returns {*} The tag.
 */
export function tagOf(x) {
	return x.tag;
}

/**
 * Whether `x` is a `Vault`, checked in the file that defines the class.
 * @param {*} x - The value.
 * @returns {boolean} The answer.
 */
export function isVault(x) {
	return x instanceof Vault;
}

/**
 * Hand a value back as the class's own file holds it.
 * @param {*} x - The value.
 * @returns {*} The value.
 */
export function echo(x) {
	return x;
}
