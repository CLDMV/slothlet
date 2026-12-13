/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_write/api/k/gone.mjs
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
const r = Proxy.revocable({ n: 0 }, {});
(globalThis.PXR = r.revoke);
export const gone = r.proxy;
export const one = 1;
