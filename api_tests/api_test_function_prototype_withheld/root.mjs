/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_function_prototype_withheld/root.mjs
 *	@Date: 2026-12-19T06:06:50-08:00 (1797689210)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T06:14:57-08:00 (1797689697)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api root's file: its default export is a plain function, which holds its own `prototype`
 * writable and not configurable, as every plain function does.
 * @module api_test_function_prototype_withheld.root
 */

/**
 * The root function.
 * @param {number} [a=0] - A number.
 * @param {number} [b=0] - Another.
 * @returns {string} `"root:<a+b>"`.
 * @example
 * api(1, 2); // "root:3"
 */
export default function root(a = 0, b = 0) {
	return `root:${a + b}`;
}
