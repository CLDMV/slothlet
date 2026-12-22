/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/lib/touch.mjs
 *	@Date: 2026-12-19T19:28:31-08:00 (1797737311)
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
 * The routes a module touches a node holding a module's own Proxy by, shared by the `user` files of both trees.
 * @module api_test_module_proxy_traps.lib.touch
 */

import { self } from "@cldmv/slothlet/runtime";
import { inspect } from "node:util";
import { note } from "./log.mjs";

/**
 * A class the node is no instance of, for `instanceof` to walk the node's prototypes against.
 */
class Probe {}

/**
 * The routes that touch the node, after it is awaited.
 * @type {Object<string, function(object): *>}
 */
const ROUTES = {
	read: (node) => node.box,
	has: (node) => "box" in node,
	descriptor: (node) => Object.getOwnPropertyDescriptor(node, "box"),
	keys: (node) => Object.keys(node),
	json: (node) => JSON.stringify(node),
	string: (node) => String(node),
	instanceof: (node) => node instanceof Probe,
	prototype: (node) => Object.getPrototypeOf(node),
	extensible: (node) => Object.isExtensible(node),
	remove: (node) => {
		delete node.a;
		return "removed";
	},
	assign: (node) => {
		node.a = 2;
		return "assigned";
	},
	define: (node) => {
		Object.defineProperty(node, "a", { __proto__: null, value: 3, writable: true, enumerable: true, configurable: true });
		return "defined";
	},
	inspect: (node) => inspect(node),
	close: (node) => node.close()
};

export { ROUTES };

/**
 * Await the node, then touch it by the route. The record is marked (`awaited`) once the await settles, so what the route
 * itself runs is told apart from what a lazy node's first load ran before it.
 * @param {string} name - The node.
 * @param {string} route - A key of {@link ROUTES}, or "await".
 * @returns {Promise<string>} "answered", or the error's code.
 */
export async function touchNode(name, route) {
	try {
		const node = await self[name];
		note("awaited");
		if (route !== "await") void ROUTES[route](node);
		return "answered";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
