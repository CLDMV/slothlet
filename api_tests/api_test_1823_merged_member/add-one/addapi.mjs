/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_member/add-one/addapi.mjs
 *	@Date: 2026-12-23T20:41:12-08:00 (1798087272)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:41:12-08:00 (1798087272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module added onto `p`: its default object holds `me`, an accessor whose setter stores three times
 * what it is given.
 */
let state = 1;

export default {
	get me() {
		return state;
	},
	set me(value) {
		state = value * 3;
	}
};
