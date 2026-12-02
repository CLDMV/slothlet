/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_api_node_default_constructor/single/instance.mjs
 *	@Date: 2026-12-01T03:51:20-08:00 (1796125880)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:51:20-08:00 (1796125880)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An instance of a class written in this file, the file's default export.
 * @module api_test_api_node_default_constructor/single/instance
 */

/** A class with a method of its own. */
class Point {
	/**
	 * @param {number} x - The x.
	 * @param {number} y - The y.
	 */
	constructor(x, y) {
		this.x = x;
		this.y = y;
	}

	/**
	 * @returns {number} The sum of the members.
	 */
	sum() {
		return this.x + this.y;
	}
}

/** The file's default export. */
export default new Point(1, 2);
