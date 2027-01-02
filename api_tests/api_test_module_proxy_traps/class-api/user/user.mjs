/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/class-api/user/user.mjs
 *	@Date: 2026-12-19T19:09:09-08:00 (1797736149)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:31-08:00 (1797737611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that touches the module's own Proxy over a class instance (`cpx`) by each route, so the rules' caller (`user.**`) matches it.
 * @module api_test_module_proxy_traps.class-api.user.user
 */

import { touchNode } from "../../lib/touch.mjs";

/**
 * Await the Proxy's node, then touch it by the route (see `touchNode` in `lib/touch.mjs`).
 * @param {string} route - The route, or "await".
 * @returns {Promise<string>} "answered", or the error's code.
 */
export async function touch(route) {
	return touchNode("cpx", route);
}
