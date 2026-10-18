/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/classes/base.mjs
 *	@Date: 2026-10-18T02:08:17-07:00 (1792314497)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:00:17-07:00 (1792339217)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf exporting classes other leaves extend (#626).
 * @module api_test_raw_leaf_import.classes.base
 */

/**
 * A class to extend.
 */
export class Base {
	/**
	 * Its name.
	 * @returns {string} "base".
	 */
	kind() {
		return "base";
	}
}

/**
 * An error class to extend.
 */
export class BaseError extends Error {}

/**
 * A guarded operation.
 * @returns {string} "classes-secret".
 */
export function guardedCls() {
	return "classes-secret";
}

/**
 * An object the importer may read, holding the guarded operation.
 * @type {{secretFn: Function}}
 */
export const box = { secretFn: guardedCls };

/**
 * Plain data the importer may read.
 * @type {Array<number>}
 */
export const list = [1];

/**
 * A class answering instanceof itself.
 */
export class Custom {
	/**
	 * Whether a value is tagged "custom".
	 * @param {*} value - The value.
	 * @returns {boolean} True when tagged.
	 */
	static [Symbol.hasInstance](value) {
		return value?.tag === "custom";
	}
}

/**
 * A class inheriting {@link Custom}'s instanceof.
 */
export class SubCustom extends Custom {}

/**
 * A class instance whose method comes from its class.
 */
class Holder {
	/**
	 * A guarded method.
	 * @returns {string} "inst-secret".
	 */
	reveal() {
		return "inst-secret";
	}
}

/**
 * An instance of {@link Holder}.
 * @type {Holder}
 */
export const inst = new Holder();

/**
 * An object with an accessor pair, storing what it is given.
 * @type {{v: *}}
 */
export const holder = {
	stored: null,
	get v() {
		return this.stored;
	},
	set v(next) {
		this.stored = next;
	}
};
