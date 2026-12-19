/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_kept_collected/api/ns/a.mjs
 *	@Date: 2026-12-13T11:50:13-08:00 (1797191413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T01:19:14-08:00 (1797239954)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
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
