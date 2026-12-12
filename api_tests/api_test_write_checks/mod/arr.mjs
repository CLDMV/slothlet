/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks/mod/arr.mjs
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
 * @fileoverview A file that exports an array holding named members, a getter and setter pair among them.
 * @module api_tests/api_test_write_checks/mod/arr
 */

/** The array. */
export const list = [1, 2];

list.d = 1;
list.store = 1;
Object.defineProperty(list, "sx", {
	get() {
		return list.store;
	},
	set(value) {
		list.store = value;
	},
	enumerable: true,
	configurable: true
});
Object.defineProperty(list, "so", {
	set(value) {
		list.store = value;
	},
	enumerable: true,
	configurable: true
});

/** A data member beside it. */
export const y = 1;
