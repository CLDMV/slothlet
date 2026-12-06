/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1121/victim/v.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T22:00:33-08:00 (1796536833)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class's own file: the class and a leaf that hands back what it was handed (#1121).
 * @module api_test_1121.victim.v
 * @memberof module:api_test_1121
 */

/** An account with one data member, so the round trip has something to carry. */
export class Account {
	constructor() {
		this.tag = "a";
	}
}

/**
 * Hand back exactly what was handed in, as plain JavaScript's identity function does.
 * @param {*} x - The value handed in.
 * @returns {*} The same value.
 */
export function echo(x) {
	return x;
}
