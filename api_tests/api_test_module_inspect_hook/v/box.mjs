/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_inspect_hook/v/box.mjs
 *	@Date: 2026-12-13T20:28:55-08:00 (1797222535)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T22:02:47-08:00 (1797228167)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module class whose instances carry a `Symbol.toStringTag` getter and an own accessor, the way the round-3 rows
 * print them: the tag getter and `g` both count their runs on `globalThis`, so a row can tell whether a reader's
 * print ran any of the class's own code.
 */
class TC {
	constructor() {
		this.pub = 1;
		this.secret = "SECRET-TC";
		Object.defineProperty(this, "g", {
			enumerable: true,
			get() {
				globalThis.__moduleInspectTagGetterRan = (globalThis.__moduleInspectTagGetterRan ?? 0) + 1;
				return "G-SECRET";
			}
		});
	}
	get [Symbol.toStringTag]() {
		globalThis.__moduleInspectTagRan = (globalThis.__moduleInspectTagRan ?? 0) + 1;
		return "TC";
	}
}

export const tcls = new TC();
