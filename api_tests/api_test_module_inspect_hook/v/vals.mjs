/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_inspect_hook/v/vals.mjs
 *	@Date: 2026-12-13T13:38:19-08:00 (1797197899)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T22:02:48-08:00 (1797228168)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";

export const plain = { a: 1, b: { c: 2 } };
export const own = new (class Own {
	x = 1;
	[util.inspect.custom]() {
		return "OWN-HOOK-TEXT";
	}
})();

/**
 * A plain object with an inspect hook of its own, which reads a member off `this`: what it answers tells whether the
 * hook ran with the receiver plain JS gives it.
 */
export const hooked = {
	pub: 1,
	secret: "SECRET-HOOK",
	[util.inspect.custom]() {
		return `H ${this.secret}`;
	}
};

/** A function with an inspect hook of its own, which reads a member off `this`. */
export const hookedFn = Object.assign(() => "hooked fn", {
	secret: "SECRET-FN",
	[util.inspect.custom]() {
		return `F ${this.secret}`;
	}
});

/** An array with an inspect hook of its own, which reads a member off `this`. */
export const hookedArr = Object.assign(["one"], {
	secret: "SECRET-ARR",
	[util.inspect.custom]() {
		return `A ${this.secret}`;
	}
});
