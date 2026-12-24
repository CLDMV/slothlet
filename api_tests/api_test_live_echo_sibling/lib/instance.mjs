/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/lib/instance.mjs
 *	@Date: 2026-12-16T04:02:28-08:00 (1797422548)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:29:34-08:00 (1797719374)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class the fixture's modules export instances of, with the members the echo rows read: `me` and
 * `self()` answer `this`, `store` is the member a deny rule names, and `secret()` reads a private field.
 */
export class Box {
	#secret = 42;
	constructor() {
		this.store = 1;
	}
	get me() {
		return this;
	}
	self() {
		return this;
	}
	secret() {
		return this.#secret;
	}
}

export const box = new Box();
