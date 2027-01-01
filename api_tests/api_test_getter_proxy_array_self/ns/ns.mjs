/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_proxy_array_self/ns/ns.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:01-08:00 (1798824961)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that holds a plain array and its Proxy twin, and puts what it is handed into both.
 * @module api_tests/api_test_getter_proxy_array_self/ns/ns
 */

/** The plain array, and the array its Proxy stands over. */
const plain = [];
const target = [];

/** The module's own Proxy over an array. */
const parr = new Proxy(target, {});

export default {
	arr: plain,
	parr,
	/**
	 * Put a value into both arrays at an index.
	 * @param {number} index - The index.
	 * @param {*} value - The value.
	 * @returns {boolean} True once put.
	 */
	put(index, value) {
		plain[index] = value;
		target[index] = value;
		return true;
	}
};
