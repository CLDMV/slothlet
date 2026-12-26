/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/thrower.mjs
 *	@Date: 2026-12-12T15:56:36-08:00 (1797119796)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Getters that throw, string and symbol: the read throws the same way (#1377). */
export const SIZE = Symbol("size");

class Holder {
	get size() {
		throw new TypeError("getter threw");
	}
	get [SIZE]() {
		throw new TypeError("getter threw");
	}
}

export { Holder };
export default new Holder();
