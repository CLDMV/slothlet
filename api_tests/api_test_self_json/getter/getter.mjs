/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_json/getter/getter.mjs
 *	@Date: 2026-11-30T09:08:47-08:00 (1796058527)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:08-08:00 (1798825208)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A member whose `toJSON` lookup throws.
 * @module api_test_self_json.getter
 */
export const item = {
	get toJSON() {
		throw new Error("toJSON lookup threw");
	}
};
