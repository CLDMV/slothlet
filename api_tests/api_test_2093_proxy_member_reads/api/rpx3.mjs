/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/api/rpx3.mjs
 *	@Date: 2026-12-23T05:24:32-08:00 (1798032272)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T05:24:32-08:00 (1798032272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A third module's own Proxy, whose members are a function and a data member, so a row can compare what a
 * descriptor ask hands out for a function with what a read of the member hands out (#2093).
 * @module api_test_2093_proxy_member_reads/api/rpx3
 */

import { makeRec } from "../rec.mjs";

/** The function member: the same function every read answers. */
const f = () => "f";

export default makeRec({ a: 1, f });
