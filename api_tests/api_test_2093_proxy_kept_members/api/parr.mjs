/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_kept_members/api/parr.mjs
 *	@Date: 2026-12-23T08:45:10-08:00 (1798044310)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:45:10-08:00 (1798044310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { mk } from "../mk.mjs";

const target = [1, { s: "SECRET" }];
target.a = 1;
target.box = { s: "SECRET" };

export default mk(target);
