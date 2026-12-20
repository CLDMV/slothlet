/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_raw_swap/api/user/user.mjs
 *	@Date: 2026-12-19T17:26:35-08:00 (1797729995)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:30-08:00 (1797737610)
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

/**
 * The key of the code member the instance holds under a symbol.
 * @type {symbol}
 */
const SYM = Symbol.for("slothlet.test.instance-member-raw-swap.sym");

/**
 * The routes that take a member and call it: by a read and a call in one, by a description, by a spread and by handing
 * it to another module that calls it.
 */
const CALLS = {
	direct: (node, key) => node[key](),
	descriptor: (node, key) => Reflect.getOwnPropertyDescriptor(node, key)?.value(),
	spread: (node, key) => ({ ...node })[key](),
	handed: (node, key) => self.relay.call(node[key])
};

/**
 * Replace `ns.fn` and the symbol-keyed member through `ns.rswap()`, then call the member by the route.
 * @param {string} which - "fn", or "sym" for the symbol-keyed member.
 * @param {string} route - A key of {@link CALLS}.
 * @returns {Promise<string>} What the call answers, or the error's code.
 */
export async function swapThenCallMember(which, route) {
	try {
		const ns = await self.ns;
		await ns.rswap();
		return await CALLS[route](ns, which === "sym" ? SYM : "fn");
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}

/**
 * {@link swapThenCallMember} inside a full run this module opens.
 * @param {string} which - "fn" or "sym".
 * @param {string} route - A key of {@link CALLS}.
 * @returns {Promise<string>} What the call answers.
 */
export async function swapThenCallMemberInRun(which, route) {
	return self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => swapThenCallMember(which, route) });
}
