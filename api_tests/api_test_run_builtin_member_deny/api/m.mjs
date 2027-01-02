/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_member_deny/api/m.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:29:37-08:00 (1798349377)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A caller that reads, calls and writes the denied members of the instance through its own `self`.
 * @module api_tests/api_test_run_builtin_member_deny/api/m
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read what the instance's member holds, beneath the member the rules deny.
 * @returns {string} The member's value.
 */
export function read() {
	return self.reg.box.pw;
}

/**
 * Call the method of the instance's class that the rules deny.
 * @returns {number} What the method answers.
 */
export function call() {
	return self.reg.hi();
}

/**
 * Write beneath the member the rules deny, and read back what it holds.
 * @param {string} value - The value to write.
 * @returns {string} What the member holds after the write.
 */
export function write(value) {
	self.reg.box.pw = value;
	return self.reg.box.pw;
}

/**
 * Read the member the rules deny itself: reading it is traversal, so it answers as an object.
 * @returns {string} The kind of the member's value.
 */
export function holder() {
	return typeof self.reg.box;
}
