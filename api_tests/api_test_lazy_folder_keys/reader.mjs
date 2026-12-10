/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_folder_keys/reader.mjs
 *	@Date: 2026-12-09T02:00:00-08:00 (1796810400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T02:12:23-08:00 (1796811143)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read a dotted path off `self`.
 * @param {string} path - The path; empty for the root.
 * @returns {*} What is there.
 */
function at(path) {
	let node = self;
	for (const key of path ? path.split(".") : []) node = node[key];
	return node;
}

/**
 * The listing a node gives to the module reading it: its keys, a spread's keys, `for…in`, its own
 * keys, and which of `names` `in` answers for.
 * @param {string} path - The node's path; empty for the root.
 * @param {string[]} names - Names to ask `in` about.
 * @returns {{keys: string[], spreadKeys: string[], forIn: string[], ownKeys: string[], has: boolean[]}} The listing.
 */
export function list(path, names) {
	const node = at(path);
	const spread = { ...node };
	const forIn = [];
	for (const key in node) forIn.push(key);
	return {
		keys: Object.keys(node).sort(),
		spreadKeys: Object.keys(spread).sort(),
		forIn: forIn.sort(),
		ownKeys: Reflect.ownKeys(node).map(String).sort(),
		has: names.map((name) => name in node)
	};
}
