/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1121/victim/v.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:28:31-08:00 (1796545711)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class's own file: the class and the leaves the round trip and the #328 contrast go through (#1121).
 * @module api_test_1121.victim.v
 * @memberof module:api_test_1121
 */

import { self } from "@cldmv/slothlet/runtime";

/** An account with one data member and a method that reaches a sibling module, so its context can be seen. */
export class Account {
	constructor() {
		this.tag = "a";
	}

	/**
	 * Reach a sibling module through `self`; only works if the method runs with context.
	 * @returns {Promise<string>} The sibling's response.
	 */
	async ping() {
		return self.other.pong();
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

/**
 * Make a fresh instance of the class, for the contrast that an instance the caller did not hand in still comes back
 * with its context-preserving wrapper (#328).
 * @returns {Account} A new account.
 */
export function make() {
	return new Account();
}
