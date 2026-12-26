/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk/api/guest/guest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T18:04:53-08:00 (1797818693)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at a dotted path below `data`, loaded.
 * @param {string} path - The path.
 * @returns {Promise<object>} The node.
 */
const at = async (path) => {
	let node = await self.data;
	for (const name of path.split(".")) node = node[name];
	return node;
};

/**
 * Write a member of the shared node and answer its JSON walk, as this module's reader does.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {Promise<object>} What the walk answered.
 */
export const touch = async (name, value) => {
	const node = await at("shared");
	node[name] = value;
	return node.toJSON();
};
