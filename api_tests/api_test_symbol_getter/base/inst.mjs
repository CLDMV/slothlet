/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/inst.mjs
 *	@Date: 2026-12-12T12:10:00-08:00 (1797106200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:32-08:00 (1797127352)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The own-class instance: a string getter and a symbol getter beside it, with prototype controls (#1377). */
import { self } from "@cldmv/slothlet/runtime";

export const SIZE = Symbol("size");
export const SYM_DATA = Symbol("symData");

class Holder {
	constructor() {
		this.mark = "inst";
	}
	get size() {
		return "string";
	}
	get [SIZE]() {
		return "string";
	}
	[Symbol.for("sym.method")]() {
		return "sym-method";
	}
	readOwn() {
		return self.inst[SIZE];
	}
}

Object.defineProperty(Holder.prototype, SYM_DATA, { value: "proto-data", enumerable: true });

export { Holder };
export default new Holder();
