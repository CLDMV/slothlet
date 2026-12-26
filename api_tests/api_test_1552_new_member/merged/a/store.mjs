/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1552_new_member/merged/a/store.mjs
 *	@Date: 2026-12-19T13:31:37-08:00 (1797715897)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:56:16-08:00 (1797717376)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `A`'s `store.mjs`, mounted at `m` beside the other module's `store.mjs`, so both modules'
 * files merge into one node, `m.store` (#1552). Its leaf creates members on that node, one route per call.
 */
import { self } from "@cldmv/slothlet/runtime";
import { write } from "../../routes.mjs";

/**
 * Write `key` on the merged node `m.store` by one route.
 * @param {string} route - `"assign"`, `"define"`, `"reflectSet"`, `"reflectDefine"` or `"assignAll"`.
 * @param {string} key - The member written.
 * @param {*} [value=1] - The value written.
 * @returns {*} `"done"`, `false` when the route answered false, or the error code it was refused with.
 * @example
 * makeA("assign", "made"); // "done"
 */
export function makeA(route, key, value = 1) {
	return write(self.m.store, route, key, value);
}
