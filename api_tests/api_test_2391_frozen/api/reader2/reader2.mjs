/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2391_frozen/api/reader2/reader2.mjs
 *	@Date: 2026-12-30T16:12:49-08:00 (1798675969)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T16:19:10-08:00 (1798676350)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
export const read = () => self.tree.second.hns.z.o.b;
export const write = () => {
	self.tree.second.hns.z.o.b = 2;
};
