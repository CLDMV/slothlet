/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_run_view/api/reg.mjs
 *	@Date: 2026-12-27T13:06:07-08:00 (1798405567)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:49:26-08:00 (1798408166)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `Map` subclass with members of its own and methods of its class, exported as its default.
 * @module api_tests/api_test_run_builtin_run_copy/api/reg
 */
class Reg extends Map {
	box = { pw: "P" };
	count = 0;
	hi() {
		return 1;
	}
	inc() {
		return ++this.count;
	}
	me() {
		return this;
	}
	put() {
		this.set("k", 2);
		return this.size;
	}
}
export default new Reg([["a", { n: 1 }]]);
