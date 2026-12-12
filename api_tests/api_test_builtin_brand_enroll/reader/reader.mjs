/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_enroll/reader/reader.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:14:51-08:00 (1796102091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reader: runs the fixture's rows on the owner's values through `self`, with no write rule of its own.
 * @module api_test_builtin_brand_enroll/reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { runRow, runOwnRow, describeError } from "../lib/values.mjs";

/**
 * Run one row on the owner's values through `self`.
 * @param {string} name - The row.
 * @returns {object} What the reader saw.
 */
export function row(name) {
	return runRow(name, self.owner);
}

/**
 * A row through the node's own member call on the owner's regular expression.
 * @param {string} name - `"exec"` or `"replaceThrows"`.
 * @returns {object} What the reader saw.
 */
export function ownRow(name) {
	return runOwnRow(name, self.owner);
}

/**
 * The reader's own write of `lastIndex` on the owner's regular expression.
 * @returns {{written: boolean, error?: object}} Whether it went through, and the error when it did not.
 */
export function writeLastIndex() {
	try {
		self.owner.re.lastIndex = 0;
		return { written: true };
	} catch (error) {
		return { written: false, error: describeError(error) };
	}
}

/**
 * `Map.prototype.get` on the owner's map through `self`.
 * @returns {{value?: *, error?: object}} What the reader saw.
 */
export function mapGet() {
	try {
		return { value: Map.prototype.get.call(self.owner.map, "a") };
	} catch (error) {
		return { error: describeError(error) };
	}
}
