/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/api/rpx2.mjs
 *	@Date: 2026-12-22T21:06:54-08:00 (1798002414)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T22:55:47-08:00 (1798008947)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A second module's own Proxy whose `a` member is a getter that runs the callback `globalThis.rpx2Reenter`
 * holds while it is read, so a read of it runs host code inside the Proxy's own `get` trap (#2093). The callback is
 * unset for the plain twin, which then answers the member as it holds it.
 * @module api_test_2093_proxy_member_reads/api/rpx2
 */

import { makeRec } from "../rec.mjs";

/** The target the fixture's Proxy stands over: `a` runs the re-entrant callback when one is set. */
const target = () => ({
	a: 1,
	box: { s: "SECRET" },
	get reenter() {
		return globalThis.rpx2Reenter !== undefined ? globalThis.rpx2Reenter() : "plain";
	}
});

export default makeRec(target());
