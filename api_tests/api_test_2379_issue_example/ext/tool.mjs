/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_issue_example/ext/tool.mjs
 *	@Date: 2026-12-27T14:58:06-08:00 (1798412286)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:17-08:00 (1798824857)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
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
