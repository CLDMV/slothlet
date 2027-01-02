/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_member_deny/api/reg.mjs
 *	@Date: 2026-12-26T00:00:00+00:00 (1798243200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:29:36-08:00 (1798349376)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `Map` subclass with a member of its own and a method of its class, exported as its default.
 * @module api_tests/api_test_run_builtin_member_deny/api/reg
 */
class Reg extends Map {
	box = { pw: "P" };
	hi() {
		return 1;
	}
}
export default new Reg();
