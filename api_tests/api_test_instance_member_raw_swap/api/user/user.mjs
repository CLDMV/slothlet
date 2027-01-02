/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_raw_swap/api/user/user.mjs
 *	@Date: 2026-12-19T17:26:35-08:00 (1797729995)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:01:19-08:00 (1797732079)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that replaces `ns.fn` on the instance through `ns.rswap()` and then takes `fn` by a route that hands a
 * member out, so the rules' caller (`user.**`) matches it.
 * @module api_test_instance_member_raw_swap.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The routes that hand `fn` out.
 * @type {Record<string, (node: object) => *>}
 */
const ROUTES = {
	read: (node) => node.fn,
	descriptor: (node) => Object.getOwnPropertyDescriptor(node, "fn")?.value,
	spread: (node) => ({ ...node }).fn
};

/**
 * Replace `ns.fn` through `ns.rswap()`, then take `fn` by the route and call it.
 * @param {"read"|"descriptor"|"spread"} route - The route.
 * @param {boolean} readFirst - Whether `fn` is read (not called) before the replacement.
 * @returns {Promise<*>} What the call answers, "absent" for nothing handed out, or the error's code (else its name).
 */
export async function swapThenCall(route, readFirst) {
	try {
		const ns = await self.ns;
		if (readFirst) void ns.fn;
		await ns.rswap();
		const fn = ROUTES[route](ns);
		if (fn === undefined) return "absent";
		return await fn();
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}

/**
 * {@link swapThenCall} inside a full run this module opens.
 * @param {"read"|"descriptor"|"spread"} route - The route.
 * @param {boolean} readFirst - Whether `fn` is read first.
 * @returns {Promise<*>} What {@link swapThenCall} answers.
 */
export async function swapThenCallInRun(route, readFirst) {
	return self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => swapThenCall(route, readFirst) });
}
