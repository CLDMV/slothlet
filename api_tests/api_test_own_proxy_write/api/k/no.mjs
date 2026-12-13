/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_write/api/k/no.mjs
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
const no = (n) => (...a) => { calls.push(n); return false; };
export const no_ = 1;
export const refuse = logged("refuse", obj(), { set: no("set"), defineProperty: no("defineProperty"), deleteProperty: no("deleteProperty"), setPrototypeOf: no("setPrototypeOf"), preventExtensions: no("preventExtensions") });
