/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/deep.mjs
 *	@Date: 2026-12-22T13:08:29-08:00 (1797973709)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T13:57:29-08:00 (1797976649)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the deep reads walk: a node nested 300 plain objects deep and one holding a cyclic member.
 */

/**
 * A node nested 300 objects deep, the innermost holding `leaf`.
 * @type {object}
 */
export const d300 = (() => {
	let nested = { leaf: 1 };
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
})();

/**
 * A member that refers to itself, the way #2051's cyclic shape does.
 * @type {object}
 */
export const x = { conn: { open: () => "done" } };
x.conn.self = x.conn;

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
