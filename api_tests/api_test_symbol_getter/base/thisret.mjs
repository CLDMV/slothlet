/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/thisret.mjs
 *	@Date: 2026-12-12T15:56:56-08:00 (1797119816)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A getter that returns `this`, string and symbol: the answer carries the instance's field (#1377). */
export const SIZE = Symbol("size");

class Holder {
	constructor() {
		this.mark = "inst";
	}
	get size() {
		return this;
	}
	get [SIZE]() {
		return this;
	}
}

export { Holder };
export default new Holder();
