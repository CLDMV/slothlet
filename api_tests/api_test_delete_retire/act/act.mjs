/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_delete_retire/act/act.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that deletes from and stores into the api.
 * @module api_tests/api_test_delete_retire/act/act
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Delete `self.m[key]`.
 * @param {string} key - The member.
 * @returns {boolean} True once deleted.
 */
export function drop(key) {
	delete self.m[key];
	return true;
}

/**
 * Store a value at `self.m[key]`.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {boolean} True once stored.
 */
export function put(key, value) {
	self.m[key] = value;
	return true;
}
