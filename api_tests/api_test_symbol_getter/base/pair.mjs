/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/pair.mjs
 *	@Date: 2026-12-12T15:56:24-08:00 (1797119784)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Accessor pairs: a getter with a setter, string and symbol, over one field (#1377). */
export const SIZE = Symbol("size");

class Holder {
	get size() {
		return this.v;
	}
	set size(value) {
		this.v = value;
	}
	get [SIZE]() {
		return this.v;
	}
	set [SIZE](value) {
		this.v = value;
	}
}

export { Holder };
export default new Holder();
