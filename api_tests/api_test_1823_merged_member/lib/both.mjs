/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_member/lib/both.mjs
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
 * @fileoverview The one object two files export: `me` stores three times what it is given on whatever object the setter
 * runs on, and the other members change `me` on the object itself.
 */
export const both = {
	_me: 1,
	get me() {
		return this._me;
	},
	set me(value) {
		this._me = value * 3;
	},
	remove() {
		delete both.me;
	},
	store() {
		Object.defineProperty(both, "me", { value: 2, writable: true, enumerable: true, configurable: true });
	},
	lock() {
		Object.defineProperty(both, "me", { value: 2, writable: false, enumerable: true, configurable: true });
	},
	swap() {
		Object.defineProperty(both, "me", {
			get() {
				return this._me;
			},
			set(value) {
				this._me = value * 4;
			},
			enumerable: true,
			configurable: true
		});
	}
};
