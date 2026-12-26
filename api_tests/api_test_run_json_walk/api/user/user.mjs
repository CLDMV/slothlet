/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk/api/user/user.mjs
 *	@Date: 2026-12-13T20:11:54-08:00 (1797221514)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:06:45-08:00 (1797772005)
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
 * Whether what a node's `toJSON` answers inherits from `Object.prototype`, as the plain object it stands for does.
 * @param {string} path - The node's path below `data`.
 * @returns {Promise<boolean>} True when it does.
 */
export const shapeProto = async (path) => Object.getPrototypeOf((await at(path)).toJSON()) === Object.prototype;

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

/**
 * Write a member of the shared node and answer its JSON walk.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {Promise<object>} What the walk answered.
 */
export const touch = async (name, value) => {
	const node = await at("shared");
	node[name] = value;
	return node.toJSON();
};

/**
 * Write one member of the shared node, answer its JSON walk, write another and answer the walk again: the first
 * walk's result is what a reader keeps, and the second call's answer is the next call's.
 * @param {string} first - The first member.
 * @param {string} second - The second member.
 * @returns {Promise<object>} The first walk's result.
 */
export const twice = async (first, second) => {
	const node = await at("shared");
	node[first] = 1;
	const kept = node.toJSON();
	node[second] = 1;
	node.toJSON();
	return kept;
};

/**
 * Write one member of the shared node, serialize it through a replacer that keeps the object it is handed, write
 * another and answer the walk again.
 * @param {string} first - The first member.
 * @param {string} second - The second member.
 * @returns {Promise<object>} The object the replacer was handed.
 */
export const replaced = async (first, second) => {
	const node = await at("shared");
	node[first] = 1;
	const seen = [];
	JSON.stringify(node, (key, value) => {
		if (key === "") seen.push(value);
		return value;
	});
	node[second] = 1;
	node.toJSON();
	return seen[0];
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
