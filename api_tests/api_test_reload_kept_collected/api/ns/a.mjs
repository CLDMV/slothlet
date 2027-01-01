/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_collected/api/ns/a.mjs
 *	@Date: 2026-12-13T11:50:13-08:00 (1797191413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:10-08:00 (1798825150)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export const box = {
	mark: "old",
	inner() {
		return "old-inner";
	}
};
export function f() {
	return "old-f";
}
