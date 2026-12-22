/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/api/user/user.mjs
 *	@Date: 2026-12-19T17:22:18-08:00 (1797729738)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:13-08:00 (1797832333)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that touches the module's own Proxy (`rpx`) by each route, so the rules' caller (`user.**`) matches it.
 * @module api_test_module_proxy_traps.api.user.user
 */

import { touchNode } from "../../lib/touch.mjs";

/**
 * Await a Proxy node of this tree, then touch it by the route (see `touchNode` in `lib/touch.mjs`). One argument
 * touches `rpx`; two name the node first.
 * @param {string} name - The node, or the route when the node is `rpx`.
 * @param {string} [route] - The route, when the node is named.
 * @returns {Promise<string>} "answered", or the error's code.
 */
export async function touch(name, route) {
	return route === undefined ? touchNode("rpx", name) : touchNode(name, route);
}
