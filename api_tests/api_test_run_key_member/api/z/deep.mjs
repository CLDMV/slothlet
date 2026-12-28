/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_key_member/api/z/deep.mjs
 *	@Date: 2026-12-27T20:00:00-08:00 (1798430400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:00:00-08:00 (1798430400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function carrying a member, in a folder of its own.
 * @module api_tests/api_test_run_key_member/api/z/deep
 */

/** A function carrying a member. */
export const g = Object.assign(
	function g() {
		return 1;
	},
	{
		sub: Object.assign(
			function sub() {
				return 2;
			},
			{ n: 1 }
		)
	}
);
