/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/lib/twin.mjs
 *	@Date: 2026-12-19T15:10:39-08:00 (1797721839)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:23:47-08:00 (1797722627)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Base } from "echo-base";

/**
 * @fileoverview The class the twin rows export instances of, once beside a named export and once alone in its file.
 * `me`, `self()`, `inherited()` (from a package's class) and the own function `ownFn` answer `this`; `secret()` reads a
 * private field and `sib()` hands a second instance of the class.
 */
export class TwinBox extends Base {
	#secret = 42;
	constructor() {
		super();
		this.store = 1;
		this.ownFn = function () {
			return this;
		};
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
	sib() {
		return new TwinBox();
	}
}
