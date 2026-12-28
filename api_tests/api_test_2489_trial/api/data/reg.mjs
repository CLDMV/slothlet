/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2489_trial/api/data/reg.mjs
 *	@Date: 2026-12-27T15:11:14-08:00 (1798413074)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T16:49:37-08:00 (1798418977)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The same Map subclass at the nested path `data.reg`, for the deny one folder down. */
class Reg extends Map {
	box = { pw: "P" };
	count = 0;
	hi() {
		return 1;
	}
	inc() {
		return ++this.count;
	}
}
export default new Reg([["b", { n: 2 }]]);
