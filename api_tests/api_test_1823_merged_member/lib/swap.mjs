/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_member/lib/swap.mjs
 *	@Date: 2026-12-23T20:41:12-08:00 (1798087272)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:41:12-08:00 (1798087272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The object a module exports whose accessor `me` the module replaces with one that has a variable of its
 * own, made fresh on each call: a plain-JS twin of it that the tests run the same code on.
 */

/**
 * Make a fresh object. `me` stores three times what it is given until `replace()` puts a getter and a setter over another
 * variable in its place.
 * @returns {object} The object.
 */
export function makeSwap() {
	let first = 1;
	let second = 1;
	const obj = {
		get me() {
			return first;
		},
		set me(value) {
			first = value * 3;
		}
	};
	obj.replace = () => {
		Object.defineProperty(obj, "me", {
			get() {
				return second;
			},
			set(value) {
				second = value;
			},
			enumerable: true,
			configurable: true
		});
	};
	return obj;
}
