/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_api_node_default_constructor/lib/ask.mjs
 *	@Date: 2026-12-01T03:51:20-08:00 (1796125880)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:58:24-08:00 (1796126304)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The questions asked of a value's constructor and prototype, shared by the test (on the value imported
 * as plain JavaScript and on its api node) and the reader (through `self`). Not mounted: no leaf of any module.
 * @module api_test_api_node_default_constructor/lib/ask
 */

/**
 * Run a check, answering what it returned, or the code (or name) of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * The built-in global a name refers to, when it is a function.
 * @param {*} name - The name.
 * @returns {Function|undefined} The global.
 */
function builtin(name) {
	const value = typeof name === "string" ? globalThis[name] : undefined;
	return typeof value === "function" ? value : undefined;
}

/**
 * What a value answers about its constructor and prototype.
 * @param {*} node - The value or its node.
 * @returns {object} The answers.
 */
export function ask(node) {
	return {
		name: answer(() => node.constructor?.name ?? null),
		type: answer(() => typeof node.constructor),
		prototypeMatches: answer(() => node.constructor?.prototype === Object.getPrototypeOf(node)),
		prototypeName: answer(() => Object.getPrototypeOf(node)?.constructor?.name ?? null),
		isGlobal: answer(() => builtin(node.constructor?.name) !== undefined && node.constructor === builtin(node.constructor.name)),
		prototypeIsGlobal: answer(() => {
			const prototype = Object.getPrototypeOf(node);
			const global = builtin(prototype?.constructor?.name);
			return global !== undefined && prototype === global.prototype;
		}),
		instanceOfPrototype: answer(() => {
			const owner = Object.getPrototypeOf(node)?.constructor;
			return typeof owner === "function" ? node instanceof owner : null;
		}),
		instanceOfConstructor: answer(() => (typeof node.constructor === "function" ? node instanceof node.constructor : null)),
		instanceOfObject: answer(() => node instanceof Object),
		has: answer(() => "constructor" in node),
		own: answer(() => Object.hasOwn(node, "constructor"))
	};
}

/**
 * What a value answers through `__proto__`: whether it is the prototype `Object.getPrototypeOf` gives, and that
 * prototype's class name.
 * @param {*} node - The value or its node.
 * @returns {object} The answers.
 */
export function askProto(node) {
	return {
		same: answer(() => node.__proto__ === Object.getPrototypeOf(node)),
		name: answer(() => node.__proto__?.constructor?.name ?? null),
		type: answer(() => (node.__proto__ === null ? "null" : typeof node.__proto__))
	};
}
