/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2370_stored_stand_in/api/w/w.mjs
 *	@Date: 2026-12-26T21:20:41-08:00 (1798348841)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:39:33-08:00 (1798349973)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const store = () => {
	self.t = self.data.tool;
};

export const load = () => self.data.tool();

export const call = () => self.t();
