/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_inspect_hook/guest/probeFmt.mjs
 *	@Date: 2026-12-13T13:38:19-08:00 (1797197899)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:40:45-08:00 (1797259245)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const probeFmt = async (path) => {
	let node = self.v;
	for (const key of path.split(".")) node = await node[key];
	return util.format("%o", node);
};
