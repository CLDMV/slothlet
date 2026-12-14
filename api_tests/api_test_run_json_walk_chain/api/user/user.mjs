/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk_chain/api/user/user.mjs
 *	@Date: 2026-12-14T00:00:00-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at a dotted path below `data`, loaded.
 * @param {string} path - The path.
 * @returns {Promise<object>} The node.
 */
const at = async (path) => {
	let node = await self.data;
	for (const name of path.split(".")) node = node[name];
	return node;
};

/**
 * Write a member of a node.
 * @param {string} path - The node's path below `data`.
 * @param {string} name - The member.
 * @param {*} value - The value.
 * @returns {Promise<void>}
 */
export const put = async (path, name, value) => {
	(await at(path))[name] = value;
};

/**
 * Serialize a node.
 * @param {string} path - The node's path below `data`.
 * @returns {Promise<string>} The JSON text.
 */
export const dump = async (path) => JSON.stringify(await at(path));

/**
 * Give a node a `toJSON` of its own, then serialize it and call it.
 * @returns {Promise<string[]>} The JSON text and what the call gave.
 */
export const own = async () => {
	const node = await at("obj");
	node.toJSON = () => "mine";
	return [JSON.stringify(node), node.toJSON()];
};

/**
 * Make a node hold itself, then serialize it.
 * @returns {Promise<string>} The name of the error thrown, or `none`.
 */
export const loop = async () => {
	const node = await at("obj");
	node.self = node;
	try {
		JSON.stringify(node);
		return "none";
	} catch (error) {
		return error instanceof TypeError ? "TypeError" : `other:${error?.name}`;
	}
};

/**
 * The best time of a batch of serializations of a node.
 * @param {string} path - The node's path below `data`.
 * @returns {Promise<number>} Microseconds for one.
 */
export const bench = async (path) => {
	const node = await at(path);
	let best = Infinity;
	for (let round = 0; round < 5; round++) {
		const start = performance.now();
		for (let count = 0; count < 5; count++) JSON.stringify(node);
		best = Math.min(best, ((performance.now() - start) * 1000) / 5);
	}
	return best;
};

/** The node a call kept, for a later call to serialize. */
let kept;

/**
 * Keep the node at a path.
 * @param {string} path - The node's path below `data`.
 * @returns {Promise<void>}
 */
export const keep = async (path) => {
	kept = await at(path);
};

/**
 * Serialize the node kept.
 * @returns {Promise<string>} The JSON text.
 */
export const dumpKept = async () => JSON.stringify(kept);
