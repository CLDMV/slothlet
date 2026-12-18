/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/k/arr.mjs
 *	@Date: 2026-12-13T16:53:36-08:00 (1797209616)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T17:27:07-08:00 (1797211627)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file holding an array node fronted by a logged Proxy, and a member beside it.
 * @module api_test_own_proxy_run/api/k/arr
 */

import { logged } from "../../lib.mjs";

export const arr = logged("arr", [0, 1]);

export const one = 1;
