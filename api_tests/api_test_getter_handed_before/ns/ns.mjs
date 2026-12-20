/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_handed_before/ns/ns.mjs
 *	@Date: 2026-12-20T08:26:22-08:00 (1797783982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:17-08:00 (1797784757)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that hands out functions its getters answer, and their twins held as data members.
 * @module api_tests/api_test_getter_handed_before/ns/ns
 */

/** The functions, one per way they are handed out: each answered by a getter (`get`) and held by a data member (`data`). */
const held = {};
for (const way of ["direct", "object", "array", "promise"]) {
	held[way] = {
		get: function handedByGetter() {
			return "ran";
		},
		data: function handedByData() {
			return "ran";
		}
	};
}

/** How each way hands a function out. */
const WAYS = {
	direct: (fn) => fn,
	object: (fn) => ({ fn }),
	array: (fn) => [fn],
	promise: (fn) => Promise.resolve(fn)
};

export default {
	get direct() {
		return held.direct.get;
	},
	get object() {
		return held.object.get;
	},
	get array() {
		return held.array.get;
	},
	get promise() {
		return held.promise.get;
	},
	ddirect: held.direct.data,
	dobject: held.object.data,
	darray: held.array.data,
	dpromise: held.promise.data,
	/**
	 * Hand a function out.
	 * @param {string} way - How: `direct`, `object`, `array` or `promise`.
	 * @param {string} kind - Which: `get` or `data`.
	 * @returns {*} The function, as itself or in what the way puts it in.
	 */
	hand(way, kind) {
		return WAYS[way](held[way][kind]);
	}
};
