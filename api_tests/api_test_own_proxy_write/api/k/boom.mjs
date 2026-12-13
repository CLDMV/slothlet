/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_write/api/k/boom.mjs
 *	@Date: 2026-12-12T22:31:33-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:31:33-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { logged, obj, Box, calls } from "../../lib.mjs";
export const boom = logged("boom", obj(), { set: () => { throw new RangeError("from the trap"); } });
export const one = 1;
