/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2392_proxy/api/reader2/reader2.mjs
 *	@Date: 2026-12-30T16:59:52-08:00 (1798678792)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:39:19-08:00 (1798681159)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
export const read = () => self.tree.second.hns.z.o.b;
export const write = () => {
	self.tree.second.hns.z.o.b = 2;
};
