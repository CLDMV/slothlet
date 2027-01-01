/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/objret.mjs
 *	@Date: 2026-12-12T15:56:43-08:00 (1797119803)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:03-08:00 (1798825263)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A getter that returns an object, string and symbol (#1377). */
export const SIZE = Symbol("size");

class Holder {
	get size() {
		return { mark: "obj" };
	}
	get [SIZE]() {
		return { mark: "obj" };
	}
}

export { Holder };
export default new Holder();
