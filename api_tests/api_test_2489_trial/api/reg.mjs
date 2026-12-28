/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2489_trial/api/reg.mjs
 *	@Date: 2026-12-27T15:11:10-08:00 (1798413070)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T16:49:38-08:00 (1798418978)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A Map subclass with own members, a private field and a put, the trial's root reg. */
class Reg extends Map {
	box = { pw: "P" };
	count = 0;
	#s = 7;
	hi() {
		return 1;
	}
	inc() {
		return ++this.count;
	}
	put() {
		this.set("p", 1);
		return this.get("p");
	}
	readPrivate() {
		return this.#s;
	}
}
export default new Reg([["a", { n: 1 }]]);
