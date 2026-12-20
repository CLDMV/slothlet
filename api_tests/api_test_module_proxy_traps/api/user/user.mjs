/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/api/user/user.mjs
 *	@Date: 2026-12-19T17:22:18-08:00 (1797729738)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:04:08-08:00 (1797732248)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that touches the module's own Proxy (`rpx`) by each route, so the rules' caller (`user.**`) matches it.
 * @module api_test_module_proxy_traps.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";
import { note } from "../../lib/log.mjs";

/**
 * The routes that touch a member of the Proxy, after the node is awaited.
 * @type {Record<string, (node: object) => *>}
 */
const ROUTES = {
	read: (node) => node.box,
	has: (node) => "box" in node,
	descriptor: (node) => Object.getOwnPropertyDescriptor(node, "box"),
	keys: (node) => Object.keys(node)
};

/**
 * Await the Proxy's node, then touch it by the route. The record is marked (`awaited`) once the await settles, so what
 * the route itself runs is told apart from what a lazy node's first load ran before it.
 * @param {"await"|"read"|"has"|"descriptor"|"keys"} route - The route; `await` only awaits the node.
 * @returns {Promise<string>} "answered" when the route answered, or the error's code (else its name).
 */
export async function touch(route) {
	try {
		const node = await self.rpx;
		note("awaited");
		if (route !== "await") void ROUTES[route](node);
		return "answered";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
