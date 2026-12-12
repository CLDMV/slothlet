/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patch_own_proxy/api/holder.mjs
 *	@Date: 2026-12-09T04:16:45-08:00 (1796818605)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T12:40:27-08:00 (1796848827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The same Proxy, as a member value of an exported object. @type {{ gated: Proxy<object> }} */
export const node = { gated: makeProxy() };

import { makeProxy } from "../lib/proxy.mjs";
