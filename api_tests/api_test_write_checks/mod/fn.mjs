/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks/mod/fn.mjs
 *	@Date: 2026-12-12T15:46:05-08:00 (1797119165)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:46:05-08:00 (1797119165)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose default export is a function holding members of its own, a getter and setter pair among them.
 * @module api_tests/api_test_write_checks/mod/fn
 */

/**
 * The function.
 * @returns {number} One.
 */
export default function fn() {
	return 1;
}

fn.d = 1;
fn.store = 1;
Object.defineProperty(fn, "sx", {
	get() {
		return fn.store;
	},
	set(value) {
		fn.store = value;
	},
	enumerable: true,
	configurable: true
});
Object.defineProperty(fn, "so", {
	set(value) {
		fn.store = value;
	},
	enumerable: true,
	configurable: true
});
