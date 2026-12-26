/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_writes_before_tree/lib/values.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:06:22-08:00 (1796108782)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the `data` module exports, made fresh on each call: the module's own set, and a plain-JS
 * twin of it that the tests run the same code on to get the expected answers.
 */

/**
 * Make a fresh set of the module's values.
 * @returns {object} The values.
 */
export function makeValues() {
	const map = new Map([["k", 1]]);
	map.tag0 = 1;
	const set = new Set([1]);
	set.tag0 = 1;
	return {
		cfg: { n: 1, m: 1, nested: { a: 1 } },
		list: [1, 2],
		map,
		set,
		date: new Date(0),
		bytes: new Uint8Array([1, 2])
	};
}
