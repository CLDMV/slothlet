/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/base.mjs
 *	@Date: 2026-12-12T15:56:08-08:00 (1797119768)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:32-08:00 (1797127352)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A base class one level up: the symbol getter is inherited from the base's prototype (#1377). */
export const SIZE = Symbol("size");

class Base {
	get size() {
		return "string-base";
	}
	get [SIZE]() {
		return "string-base";
	}
}

class Holder extends Base {}

export { Holder };
export default new Holder();
