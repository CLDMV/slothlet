/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise/api/caller.mjs
 *	@Date: 2026-11-30T20:09:17-08:00 (1796098157)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:08-08:00 (1798824968)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Calls the owner through self and drops the result.
 * @module api_test_handled_promise/caller
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Call `owner.handled` and drop what it returns.
 * @returns {string} A marker.
 */
export function drop() {
	self.owner.handled();
	return "dropped";
}
