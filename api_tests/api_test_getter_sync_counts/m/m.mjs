/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_sync_counts/m/m.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:39-08:00 (1797814299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose accessors count their own runs, one of which reads `this.val` and one of which throws.
 * @module api_tests/api_test_getter_sync_counts/m/m
 */

import { state } from "../lib/state.mjs";

/** The data member beside the getters. */
const data = { s: "value" };

/** The object the accessors sit on, with the count of each getter's runs in the shared state. */
const members = {
	d: data,
	val: "set",
	count(key) {
		return state.runs[key] ?? 0;
	}
};

for (const key of ["acc", "thisval", "boom"]) {
	Object.defineProperty(members, key, {
		enumerable: true,
		configurable: true,
		get() {
			state.runs[key] = (state.runs[key] ?? 0) + 1;
			if (key === "thisval") return this.val;
			if (key === "boom" && state.throwing.boom) throw state.failure ?? new RangeError("the getter failed");
			return `answered ${key}`;
		}
	});
}

export default members;
