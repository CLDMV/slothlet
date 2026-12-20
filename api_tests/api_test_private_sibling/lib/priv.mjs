/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_private_sibling/lib/priv.mjs
 *	@Date: 2026-12-19T16:41:36-08:00 (1797727296)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:06:06-08:00 (1797728766)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class whose methods reach `#private` names on `this` and on another instance handed to them: a
 * private field, a private method, a private static, a `#x in o` brand check and a field read off an argument. `sib()`
 * hands back a second instance.
 */
export class Priv {
	#x = 42;
	static #count = 7;
	#twice() {
		return this.#x * 2;
	}
	secret() {
		return this.#x;
	}
	twice() {
		return this.#twice();
	}
	count() {
		return Priv.#count;
	}
	isBrand(o) {
		return #x in o;
	}
	equals(o) {
		return this.#x === o.#x;
	}
	sib() {
		return new Priv();
	}
}
