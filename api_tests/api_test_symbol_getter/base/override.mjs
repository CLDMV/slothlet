/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/override.mjs
 *	@Date: 2026-12-12T15:56:16-08:00 (1797119776)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A subclass that overrides both getters: the subclass's answers win (#1377). */
export const SIZE = Symbol("size");

class Base {
	get size() {
		return "string-base";
	}
	get [SIZE]() {
		return "string-base";
	}
}

class Holder extends Base {
	get size() {
		return "string-sub";
	}
	get [SIZE]() {
		return "string-sub";
	}
}

export { Holder };
export default new Holder();
