/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_standin_call_order/api/alpha/reload.mjs
 *	@Date: 2026-12-05T04:18:12-08:00 (1796473092)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T04:39:26-08:00 (1796474366)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reload the module at the path handed in, from inside the call's own application (see the call-ordering suite).
 * @param {string} path - The api path to reload.
 * @returns {Promise<boolean>} What the reload answers.
 */
import { self } from "@cldmv/slothlet/runtime";

export async function reload(path) {
	return await self.slothlet.api.reload(path);
}
