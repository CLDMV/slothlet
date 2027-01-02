/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patch_own_proxy/api/holder.mjs
 *	@Date: 2026-12-09T04:16:45-08:00 (1796818605)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:36-08:00 (1798825116)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The same Proxy, as a member value of an exported object. @type {{ gated: Proxy<object> }} */
export const node = { gated: makeProxy() };

import { makeProxy } from "../lib/proxy.mjs";
