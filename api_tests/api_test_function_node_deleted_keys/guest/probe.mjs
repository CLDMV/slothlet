/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_function_node_deleted_keys/guest/probe.mjs
 *	@Date: 2026-12-12T22:35:21-08:00 (1797143721)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:44:13-08:00 (1797144253)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Delete a loaded function node's `name` and `length` through `self` and report the listing (#1355).
 * @param {string} folder - The folder `self` holds.
 * @param {string} key - The node's key.
 * @returns {string[]} The listed `name` and `length` keys left.
 */
export function dropped(folder, key) {
	const node = self[folder][key];
	delete node.name;
	delete node.length;
	return Reflect.ownKeys(node).filter((name) => name === "name" || name === "length");
}
