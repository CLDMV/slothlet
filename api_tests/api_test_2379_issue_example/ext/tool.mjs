/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_issue_example/ext/tool.mjs
 *	@Date: 2026-12-27T15:23:26-08:00 (1798413806)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:27:09-08:00 (1798414029)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const drop = () => {
	delete self.ext.other;
	return "deleted";
};
export const set = () => {
	self.ext.other = { mine: 1 };
	return "replaced";
};
