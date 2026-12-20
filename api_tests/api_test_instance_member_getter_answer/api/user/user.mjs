/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_getter_answer/api/user/user.mjs
 *	@Date: 2026-12-19T19:01:48-08:00 (1797735708)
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
 * The module that reads `ns.g` or `ns.gv` (a getter answering a function) and calls what it answers by each route, so the
 * rules' caller (`user.**`) matches it.
 * @module api_test_instance_member_getter_answer.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The routes that call what the getter answers.
 */
const ROUTES = {
	direct: (ns, key) => ns[key](),
	taken: (ns, key) => {
		const f = ns[key];
		return f();
	},
	handed: (ns, key) => self.relay.call(ns[key])
};

/**
 * Put the getters' function back, optionally replace it, then call what the getter answers by the route.
 * @param {string} key - "g" or "gv".
 * @param {string} route - A key of {@link ROUTES}.
 * @param {boolean} swap - Whether `gswap()` runs first.
 * @returns {Promise<string>} What the call answers, or the error's code.
 */
export async function call(key, route, swap) {
	try {
		const ns = await self.ns;
		if (swap) await ns.gswap();
		return await ROUTES[route](ns, key);
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}

/**
 * {@link call} inside a full run this module opens.
 * @param {string} key - "g" or "gv".
 * @param {string} route - A key of {@link ROUTES}.
 * @param {boolean} swap - Whether `gswap()` runs first, inside the run.
 * @returns {Promise<string>} What the call answers.
 */
export async function callInRun(key, route, swap) {
	return self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => call(key, route, swap) });
}

/**
 * {@link call} inside a partial run this module opens.
 * @param {string} key - "g" or "gv".
 * @param {string} route - A key of {@link ROUTES}.
 * @param {boolean} swap - Whether `gswap()` runs first, inside the run.
 * @returns {Promise<string>} What the call answers.
 */
export async function callInPartialRun(key, route, swap) {
	return self.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => call(key, route, swap) });
}

/**
 * Call the function at `self[top][key]`, or at `self[top][key][sub]` when `sub` is given.
 * @param {string} top - The node.
 * @param {string} key - The member.
 * @param {string} [sub] - A member of what `key` answers.
 * @returns {Promise<string>} What the call answers, or the error's code.
 */
export async function callAt(top, key, sub) {
	try {
		const node = await self[top];
		return await (sub === undefined ? node[key]() : node[key][sub]());
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}

/**
 * List the node's keys, as the module reads it.
 * @param {string} top - The node.
 * @returns {Promise<string[]>} Its keys.
 */
export async function keys(top) {
	return Object.keys(await self[top]);
}

/**
 * {@link callAt} inside a full run this module opens.
 * @param {string} top - The node.
 * @param {string} key - The member.
 * @param {string} [sub] - A member of what `key` answers.
 * @returns {Promise<string>} What the call answers.
 */
export async function callAtInRun(top, key, sub) {
	return self.slothlet.context.scope({ context: {}, isolation: "full", fn: () => callAt(top, key, sub) });
}

/**
 * {@link callAt} inside a partial run this module opens.
 * @param {string} top - The node.
 * @param {string} key - The member.
 * @param {string} [sub] - A member of what `key` answers.
 * @returns {Promise<string>} What the call answers.
 */
export async function callAtInPartialRun(top, key, sub) {
	return self.slothlet.context.scope({ context: {}, isolation: "partial", fn: () => callAt(top, key, sub) });
}
