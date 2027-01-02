/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_calls/api/caller/caller.mjs
 *	@Date: 2026-12-10T01:16:52-08:00 (1796894212)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:57-08:00 (1798825197)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #1277: a member that reads the context and `self` of the run it is called in, and calls the `data` module's members.
 */

import { self, context } from "@cldmv/slothlet/runtime";

/**
 * The context and `self` of the run this is called in, read directly and through the `data` module.
 * @returns {Array<*>} The context's `who`, what `data.who()` answers, and what `data.readX()` answers.
 */
export function whoSelf() {
	return [context.who, self.data.who(), self.data.readX()];
}
