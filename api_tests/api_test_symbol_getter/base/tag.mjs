/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_symbol_getter/base/tag.mjs
 *	@Date: 2026-12-12T15:57:03-08:00 (1797119823)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T18:02:33-08:00 (1797127353)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Well-known symbols given by getters: toStringTag, toPrimitive, iterator, asyncIterator (#1377). */
class Holder {
	get [Symbol.toStringTag]() {
		return "Custom";
	}
	get [Symbol.toPrimitive]() {
		return () => "prim";
	}
	get [Symbol.iterator]() {
		return function named() {
			return {
				next: () => ({ done: true, value: undefined }),
				[Symbol.iterator]() {
					return this;
				}
			};
		};
	}
	get [Symbol.asyncIterator]() {
		return function named() {
			return {
				next: () => Promise.resolve({ done: true, value: undefined }),
				[Symbol.asyncIterator]() {
					return this;
				}
			};
		};
	}
}

export { Holder };
export default new Holder();
