/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patched_builtins/api/shapes.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T00:00:00-08:00 (1796112000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The base module of the patched built-ins fixture: data to clone, a function to read the text of and an
 * async function whose promise is adopted. Imports nothing, so any copy of slothlet can mount it.
 * @module api_test_patched_builtins/shapes
 */

/** An object with a nested object, cloned through its node. */
export const config = { port: 80, nested: { a: 1, list: [1, 2, 3] } };

/**
 * A function whose text is read through its node.
 * @param {number} value - A number.
 * @returns {number} The number plus one.
 */
export function named(value) {
	return value + 1;
}

/**
 * An async function: its promise is adopted by whoever awaits the call.
 * @returns {Promise<string>} `"later"`.
 */
export async function later() {
	return "later";
}
