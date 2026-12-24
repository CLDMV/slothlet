/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_function/lib/fn.mjs
 *	@Date: 2026-12-23T08:16:33-08:00 (1798042593)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:16:33-08:00 (1798042593)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object with one accessor and the calls a module changes it with, for the rows where a merge gives its node a function.
 */

/**
 * Make the object a module exports: `me` triples what it is given, and `drop` / `replace` change the accessor.
 * @returns {{obj: object, state: object}} The object and the state its setters write to.
 */
export function makeObj() {
	const state = { v: 1 };
	const obj = {
		get me() {
			return state.v;
		},
		set me(value) {
			state.v = value * 3;
		}
	};
	obj.drop = () => {
		delete obj.me;
	};
	obj.replace = () => {
		Object.defineProperty(obj, "me", {
			get() {
				return state.v;
			},
			set(value) {
				state.v = value;
			},
			enumerable: true,
			configurable: true
		});
	};
	obj.holds = () => {
		const described = Object.getOwnPropertyDescriptor(obj, "me");
		if (!described) return "none";
		return "get" in described ? "accessor" : "data";
	};
	obj.raw = () => ({ ...state });
	return { obj, state };
}
