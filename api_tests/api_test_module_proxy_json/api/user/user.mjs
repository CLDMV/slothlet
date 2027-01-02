/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_json/api/user/user.mjs
 *	@Date: 2026-12-20T00:17:24-08:00 (1797754644)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:30:31-08:00 (1797755431)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that serializes the Proxy nodes and holds a member of one on another node.
 * @module api_test_module_proxy_json.api.user.user
 */
import { self } from "@cldmv/slothlet/runtime";
import { inspect } from "node:util";
import { counts } from "../../lib/shapes.mjs";

/**
 * `JSON.stringify` of a node with the given arguments, and the reads its `get` trap made.
 * @param {string} name - The node.
 * @param {Array<*>} rest - The replacer and indent.
 * @returns {Promise<{json: string|undefined, error: string|undefined, reads: Object<string, number>}>} The answer.
 */
export async function stringify(name, ...rest) {
	const node = await self[name];
	for (const key of Object.keys(counts[name] ?? {})) delete counts[name][key];
	try {
		return { json: JSON.stringify(node, ...rest), reads: { ...counts[name] } };
	} catch (error) {
		return { error: error.constructor.name, reads: { ...counts[name] } };
	}
}

/**
 * Hold the `o` of a node on `box`.
 * @param {string} [name="px"] - The node.
 * @param {boolean} [first=true] - Whether to await the node first.
 * @returns {Promise<void>}
 */
export async function hold(name = "px", first = true) {
	await self.box;
	if (first) await self[name];
	self.box[`held_${name}`] = self[name].o;
}

/**
 * Read `deep.x` of what `box` holds of a node.
 * @param {string} [name="px"] - The node.
 * @returns {Promise<*>} The value.
 */
export async function heldX(name = "px") {
	await self.box;
	return self.box[`held_${name}`]?.deep?.x;
}

/**
 * Forget the reads a node's `get` trap made so far.
 * @param {string} name - The node.
 * @returns {void}
 */
export function reset(name) {
	for (const key of Object.keys(counts[name] ?? {})) delete counts[name][key];
}

/**
 * The reads a node's `get` trap made since the last reset.
 * @param {string} name - The node.
 * @returns {Object<string, number>} The reads, by key.
 */
export function reads(name) {
	return { ...counts[name] };
}

/**
 * `util.inspect` of a node.
 * @param {string} name - The node.
 * @returns {Promise<string>} What it prints.
 */
export async function inspected(name) {
	return inspect(await self[name]);
}
