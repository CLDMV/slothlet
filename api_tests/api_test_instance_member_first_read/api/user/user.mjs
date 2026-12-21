/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_first_read/api/user/user.mjs
 *	@Date: 2026-12-19T15:38:55-08:00 (1797723535)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:57:23-08:00 (1797724643)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that takes a member of a node by each route that hands one out, so the rules' caller (`user.**`) matches
 * it. Every function takes the node as the segments of its path and reaches it through `self` member by member.
 * @module api_test_instance_member_first_read.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at `segments`, awaited.
 * @param {Array<string>} segments - The node's path.
 * @returns {Promise<*>} The node.
 */
async function at(segments) {
	let node = self;
	for (const segment of segments) node = await node[segment];
	return node;
}

/**
 * The routes that hand a member of a node out, each answering what it hands out (`undefined` for nothing), and
 * `keys`, whether `Object.keys` lists the member.
 * @type {Record<string, (node: object, member: string) => *>}
 */
const ROUTES = {
	read: (node, member) => node[member],
	descriptor: (node, member) => Object.getOwnPropertyDescriptor(node, member)?.value,
	descriptors: (node, member) => Object.getOwnPropertyDescriptors(node)[member]?.value,
	spread: (node, member) => ({ ...node })[member],
	entries: (node, member) => Object.fromEntries(Object.entries(node))[member],
	assign: (node, member) => Object.assign({}, node)[member],
	keys: (node, member) => Object.keys(node).includes(member)
};

/**
 * What a member of the node hands out by each route that hands a member out, and what using it answers: a function
 * handed out is called, an object holding a function (`hoc`) has that function called, anything else is answered as
 * it is. Whether `Object.keys` lists the member is answered too.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @param {Array<string>} [only] - The routes to take, in order; every route when omitted.
 * @returns {Promise<object>} Per route: what the use answered, "absent" for nothing handed out, or the error's name.
 */
export async function routesAt(segments, member, only = Object.keys(ROUTES)) {
	const use = async (value) => {
		if (value === undefined) return "absent";
		if (typeof value === "function") return await value();
		if (value !== null && typeof value === "object" && typeof value.fn === "function") return await value.fn();
		return value;
	};
	const answers = {};
	for (const name of only) {
		try {
			answers[name] = await use(ROUTES[name](await at(segments), member));
		} catch (error) {
			answers[name] = error.constructor.name;
		}
	}
	return answers;
}

/**
 * {@link routesAt} inside a run this module opens.
 * @param {"full"|"partial"} isolation - The run's isolation.
 * @param {Array<string>} segments - The node's path.
 * @param {string} member - The member.
 * @param {Array<string>} [only] - The routes to take.
 * @returns {Promise<object>} What {@link routesAt} answers.
 */
export async function routesInRun(isolation, segments, member, only) {
	return self.slothlet.context.scope({ context: {}, isolation, fn: () => routesAt(segments, member, only) });
}
