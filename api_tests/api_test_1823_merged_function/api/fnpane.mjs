/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_function/api/fnpane.mjs
 *	@Date: 2026-12-23T08:16:33-08:00 (1798042593)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:16:33-08:00 (1798042593)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file of `fnpane`: its default object holds the accessor the folder's function merges with.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeObj } from "../lib/fn.mjs";

const { obj } = makeObj();

obj.writeByModule = (value) => {
	self.fnpane.me = value;
};

export default obj;
