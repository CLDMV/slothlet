/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_echo_identity/lib/instance.mjs
 *	@Date: 2026-12-15T23:53:09-08:00 (1797407589)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:19:19-08:00 (1797664759)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The class instance the fixture's modules share, with the members the echo rows read.
 */
class Box {
	#secret = 42;
	constructor() {
		this.store = 1;
		this.twin = { n: 2 };
	}
	get me() {
		return this;
	}
	who() {
		return this;
	}
	async whoAsync() {
		return this;
	}
	peek(other) {
		return other.#secret;
	}
	forward(fn, x) {
		return fn(x);
	}
	secret() {
		return this.#secret;
	}
}

export const box = new Box();
