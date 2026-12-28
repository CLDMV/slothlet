/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2489_trial/api/bytes.mjs
 *	@Date: 2026-12-27T15:11:25-08:00 (1798413085)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T16:49:37-08:00 (1798418977)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A Uint8Array subclass with own members. */
class Bytes extends Uint8Array {
	box = { pw: "P" };
	count = 0;
	hi() {
		return 2;
	}
	inc() {
		return ++this.count;
	}
}
export default new Bytes(8);
