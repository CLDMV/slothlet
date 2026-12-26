/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1552_new_member/twice/maker.mjs
 *	@Date: 2026-12-19T13:55:52-08:00 (1797717352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:56:17-08:00 (1797717377)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's leaf that creates a member on the node at a dotted path of `self`, one route per call
 * (#1552). The suites mount this folder at one point or at several.
 */
import { self } from "@cldmv/slothlet/runtime";
import { write } from "../routes.mjs";

/**
 * Write `key` on the node at `holder` by one route.
 * @param {string} holder - The node's dotted path from the top of `self` (`"p"`, `"m.store"`; `""` for the top itself).
 * @param {string} route - `"assign"`, `"define"`, `"reflectSet"`, `"reflectDefine"` or `"assignAll"`.
 * @param {string} key - The member written.
 * @param {*} [value=1] - The value written.
 * @returns {*} `"done"`, `false` when the route answered false, or the error code it was refused with.
 * @example
 * create("p", "assign", "made"); // "done"
 */
export function create(holder, route, key, value = 1) {
	let node = self;
	for (const segment of holder.split(".")) if (segment !== "") node = node[segment];
	return write(node, route, key, value);
}
