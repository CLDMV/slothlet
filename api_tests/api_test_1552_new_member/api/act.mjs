/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1552_new_member/api/act.mjs
 *	@Date: 2026-12-19T11:16:01-08:00 (1797707761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:43:20-08:00 (1797713000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The root module's leaf that creates members at the top of `self`, on its own node (`self.act`) and on a
 * second module's node (`self.data.box`), one route per call (#1552).
 */
import { self } from "@cldmv/slothlet/runtime";
import { write } from "../routes.mjs";

/** Where each target name writes. */
const HOLDERS = {
	root: () => self,
	own: () => self.act,
	box: () => self.data.box
};

/**
 * Write `key` on a target by one route.
 * @param {"root"|"own"|"box"} target - The top of `self`, this leaf's own node, or the second module's node.
 * @param {string} route - `"assign"`, `"define"`, `"reflectSet"`, `"reflectDefine"` or `"assignAll"`.
 * @param {string} key - The member written.
 * @param {*} [value=1] - The value written.
 * @returns {*} `"done"`, `false` when the route answered false, or the error code it was refused with.
 * @example
 * create("root", "assign", "made"); // "done"
 */
export function create(target, route, key, value = 1) {
	return write(HOLDERS[target](), route, key, value);
}
