/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_function_node_proto_read/reader/reader.mjs
 *	@Date: 2026-11-28T22:08:17-08:00 (1795932497)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T22:14:14-08:00 (1795932854)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module comparing what `node.__proto__` and `Object.getPrototypeOf(node)` give it for another
 * module's nodes (#1019).
 * @module api_test_function_node_proto_read/reader
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at a dotted path of `self`; `""` is `self` itself.
 * @param {string} path - The path.
 * @returns {*} The node.
 */
const at = (path) => (path === "" ? self : path.split(".").reduce((node, key) => node[key], self));

/**
 * Run a step, answering its value or the code it threw.
 * @param {function(): *} step - The step.
 * @returns {{value: *}|{threw: string}} What it gave.
 */
function attempt(step) {
	try {
		return { value: step() };
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * The prototype a node gives this module, `links` links up, by `__proto__` or by `Object.getPrototypeOf`.
 * @param {string} path - The node's path.
 * @param {"dunder"|"get"} how - Which way to read it.
 * @param {number} [links=1] - How many links up.
 * @returns {*} The prototype.
 */
function protoOf(path, how, links = 1) {
	let value = at(path);
	for (let i = 0; i < links; i++) value = how === "dunder" ? value.__proto__ : Object.getPrototypeOf(value);
	return value;
}

/**
 * Whether both reads of a node's prototype give this module the same thing, one and two links up.
 * @param {string} path - The node's path.
 * @returns {object} What each read gave, and whether they are the same value.
 */
export function compare(path) {
	const out = {};
	for (const links of [1, 2]) {
		const dunder = attempt(() => protoOf(path, "dunder", links));
		const get = attempt(() => protoOf(path, "get", links));
		out[links] = {
			dunder: "threw" in dunder ? dunder : { kind: typeof dunder.value },
			get: "threw" in get ? get : { kind: typeof get.value },
			same: "value" in dunder && "value" in get && dunder.value === get.value
		};
	}
	return out;
}

/**
 * Whether the prototype this module is given by either read is the language's own.
 * @param {string} path - The node's path.
 * @returns {{dunder: string, get: string}} The name of the language prototype each read gave, or `"other"`.
 */
export function named(path) {
	const name = (value) =>
		value === Function.prototype
			? "Function.prototype"
			: value === Object.prototype
				? "Object.prototype"
				: value === null
					? "null"
					: "other";
	return { dunder: name(protoOf(path, "dunder")), get: name(protoOf(path, "get")) };
}

/**
 * What each read of the prototype gives this module of a member: its value, or the code a refusal threw.
 * @param {string} path - The node's path.
 * @param {string} name - The member's name.
 * @returns {{dunder: object, get: object}} What each read gave.
 */
export function member(path, name) {
	return { dunder: attempt(() => protoOf(path, "dunder")[name]), get: attempt(() => protoOf(path, "get")[name]) };
}

/**
 * What each read of the prototype lists to this module.
 * @param {string} path - The node's path.
 * @returns {{dunder: object, get: object}} The listing each read gave.
 */
export function listing(path) {
	/**
	 * A listing of a prototype.
	 * @param {"dunder"|"get"} how - Which read.
	 * @returns {object} The listing.
	 */
	const list = (how) =>
		attempt(() => {
			const proto = protoOf(path, how);
			const forIn = [];
			for (const key in proto) forIn.push(key);
			return {
				keys: Object.keys(proto),
				ownKeys: Reflect.ownKeys(proto).filter((key) => typeof key === "string"),
				forIn,
				json: JSON.stringify(proto),
				spread: Object.keys({ ...proto }),
				described: Object.getOwnPropertyDescriptor(proto, "secret") === undefined ? "none" : "described"
			};
		});
	return { dunder: list("dunder"), get: list("get") };
}

/**
 * Call a method off each read of the prototype.
 * @param {string} path - The node's path.
 * @param {string} name - The method's name.
 * @returns {{dunder: object, get: object}} What each call gave.
 */
export function callVia(path, name) {
	return { dunder: attempt(() => protoOf(path, "dunder")[name]()), get: attempt(() => protoOf(path, "get")[name]()) };
}

/**
 * Write a member onto each read of the prototype.
 * @param {string} path - The node's path.
 * @param {string} name - The member's name.
 * @returns {{dunder: object, get: object}} How each write went.
 */
export function writeVia(path, name) {
	return {
		dunder: attempt(() => {
			protoOf(path, "dunder")[name] = "dunder";
			return "done";
		}),
		get: attempt(() => {
			protoOf(path, "get")[name] = "get";
			return "done";
		})
	};
}

/**
 * Read the `__proto__` of a node as a member read through `Reflect.get` and a descriptor of it, beside
 * `Object.getPrototypeOf`.
 * @param {string} path - The node's path.
 * @returns {object} Whether each gave the same value as `Object.getPrototypeOf`, or the code it threw.
 */
export function otherRoutes(path) {
	const get = attempt(() => Object.getPrototypeOf(at(path)));
	const same = (result) => ("threw" in result ? result : { same: "value" in get && result.value === get.value });
	return {
		get: "threw" in get ? get : { kind: typeof get.value },
		reflect: same(attempt(() => Reflect.get(at(path), "__proto__"))),
		bracket: same(attempt(() => at(path)["__proto__"])),
		accessor: same(attempt(() => Reflect.apply(Object.getOwnPropertyDescriptor(Object.prototype, "__proto__").get, at(path), [])))
	};
}

/**
 * The prototype a node gives this module, handed back as it is.
 * @param {string} path - The node's path.
 * @param {"dunder"|"get"} how - Which way to read it.
 * @returns {*} The prototype.
 */
export function raw(path, how) {
	return protoOf(path, how);
}

/**
 * What a getter on a node's prototype gives this module by each route that reaches it without reading it off the node:
 * `__lookupGetter__`, and a descriptor of each read of the prototype.
 * @param {string} path - The node's path.
 * @param {string} name - The getter's name.
 * @returns {{lookup: object, dunder: object, get: object}} What each route gave: what the getter answered, `"none"`
 * when nothing was found, or the code a refusal threw.
 */
export function getterRoutes(path, name) {
	const run = (getter) => (getter === undefined ? "none" : Reflect.apply(getter, at(path), []));
	const describe = (proto) => run(Object.getOwnPropertyDescriptor(proto, name)?.get);
	return {
		lookup: attempt(() => run(at(path).__lookupGetter__(name))),
		dunder: attempt(() => describe(protoOf(path, "dunder"))),
		get: attempt(() => describe(protoOf(path, "get")))
	};
}
