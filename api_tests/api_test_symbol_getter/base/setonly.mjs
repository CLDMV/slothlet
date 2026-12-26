/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/setonly.mjs
 *	@Date: 2026-12-12T15:56:30-08:00 (1797119790)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A setter with no getter, string and symbol: the read answers undefined, the write runs the setter (#1377). */
export const SIZE = Symbol("size");

class Holder {
	set size(value) {
		this.stored = value;
	}
	set [SIZE](value) {
		this.stored = value;
	}
}

export { Holder };
export default new Holder();
