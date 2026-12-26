/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1552_new_member/other/writer.mjs
 *	@Date: 2026-12-19T12:39:59-08:00 (1797712799)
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
 * @fileoverview The second module's leaf (mounted at `data`) that creates members at the top of `self`, on its own
 * module's nodes (`self.data.writer`, `self.data.box`) and on the root module's node (`self.act`), one route per call
 * (#1552).
 */
import { self } from "@cldmv/slothlet/runtime";
import { write } from "../routes.mjs";

/** Where each target name writes. */
const HOLDERS = {
	root: () => self,
	own: () => self.data.writer,
	box: () => self.data.box,
	base: () => self.act
};

/**
 * Write `key` on a target by one route.
 * @param {"root"|"own"|"box"|"base"} target - The top of `self`, this leaf's own node, its module's other node, or the
 *   root module's node.
 * @param {string} route - `"assign"`, `"define"`, `"reflectSet"`, `"reflectDefine"` or `"assignAll"`.
 * @param {string} key - The member written.
 * @param {*} [value=1] - The value written.
 * @returns {*} `"done"`, `false` when the route answered false, or the error code it was refused with.
 * @example
 * create("own", "assign", "made"); // "done"
 */
export function create(target, route, key, value = 1) {
	return write(HOLDERS[target](), route, key, value);
}
