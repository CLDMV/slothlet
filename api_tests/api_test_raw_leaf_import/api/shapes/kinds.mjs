/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/shapes/kinds.mjs
 *	@Date: 2026-10-18T00:41:03-07:00 (1792309263)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:31-07:00 (1792310371)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf handing its guarded function out through every object shape (#626).
 * @module api_test_raw_leaf_import.shapes.kinds
 */

/**
 * The guarded operation.
 * @returns {string} "shape-secret".
 */
export function secret() {
	return "shape-secret";
}

/**
 * The function behind a getter.
 * @type {{fn: Function}}
 */
export const viaGetter = {
	get fn() {
		return secret;
	}
};

/**
 * The function as a plain member.
 * @type {{fn: Function}}
 */
export const plain = { fn: secret };

/**
 * The function under a symbol key.
 * @type {object}
 */
export const bySymbol = { [Symbol.for("raw-leaf-import.k")]: secret };

/**
 * The function as a non-enumerable member.
 * @type {object}
 */
export const hidden = Object.defineProperty({}, "fn", { value: secret, enumerable: false });

/**
 * The function held in a Map.
 * @type {Map<string, Function>}
 */
export const registry = new Map([["s", secret]]);

/**
 * The function five levels down.
 * @type {object}
 */
export const deep = { a: { b: { c: { d: { e: secret } } } } };

/**
 * A function carrying the guarded one as its own property.
 * @returns {string} "host".
 */
export function host() {
	return "host";
}
host.inner = secret;

/**
 * A class with a static method and a prototype method.
 */
export class Svc {
	/**
	 * A static method.
	 * @returns {string} "static".
	 */
	static run() {
		return "static";
	}

	/**
	 * A prototype method.
	 * @returns {string} "method".
	 */
	method() {
		return "method";
	}
}
