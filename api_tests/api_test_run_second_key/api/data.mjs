/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_second_key/api/data.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node with a nested object of the module's own.
 * @module api_tests/api_test_run_second_key/api/data
 */

/**
 * A nested object of the module's own.
 * @type {{n: number, inner: {n: number}}}
 */
export const box = { n: 1, inner: { n: 1 } };

/**
 * A function carrying members.
 */
export const fn = Object.assign(
	function answer() {
		return 1;
	},
	{ n: 1, inner: { n: 1 } }
);

/**
 * An instance of a class with a private field.
 */
export const inst = new (class Tally {
	#secret = 1;
	n = 1;
	inner = { n: 1 };

	/**
	 * Read the private field.
	 * @returns {number} The value.
	 */
	secret() {
		return this.#secret;
	}
})();

/**
 * An array.
 * @type {Array<number|{n: number}>}
 */
export const arr = [1, { n: 1 }];

/**
 * Answer, so a caller can load the node before it uses it.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}
