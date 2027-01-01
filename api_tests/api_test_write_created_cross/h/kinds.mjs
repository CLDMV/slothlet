/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/h/kinds.mjs
 *	@Date: 2026-12-27T22:40:25-08:00 (1798440025)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:41-08:00 (1798825301)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module holding the kinds of member another module creates a member on: a function, a class, and a
 * data object holding a function.
 */

/**
 * A function leaf with no members.
 * @returns {string} `"leaf"`.
 * @example
 * leaf(); // "leaf"
 */
export const leaf = () => "leaf";

/**
 * A class leaf.
 */
export class Cls {
	/**
	 * A method of the class.
	 * @returns {string} `"hi"`.
	 * @example
	 * new Cls().hi(); // "hi"
	 */
	hi() {
		return "hi";
	}
}

/**
 * A data object holding a function.
 * @type {{q: number, fn: function(): string}}
 */
export const plain = { q: 1, fn: () => "in-data" };
