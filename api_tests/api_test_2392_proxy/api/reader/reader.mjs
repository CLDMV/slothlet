/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2392_proxy/api/reader/reader.mjs
 *	@Date: 2026-12-30T16:59:52-08:00 (1798678792)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:39:18-08:00 (1798681158)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
export const read = () => self.tree.first.hns.z.o.b;
export const write = () => {
	self.tree.first.hns.z.o.b = 2;
};
export const del = () => {
	delete self.tree.first.hns.z.o.b;
};
