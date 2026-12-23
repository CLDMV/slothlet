/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_fnfolder/leaves/closer.mjs
 *	@Date: 2026-12-12T09:53:53-08:00 (1797098033)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T12:55:46-08:00 (1797713746)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that closes a node of the api through `self`.
 * @module api_test_structure_close_fnfolder.leaves.closer
 */

import { self } from "@cldmv/slothlet/runtime";

/** The node the module holds across calls, set by `hold`. */
let held;

/**
 * Close the node at a dotted path of `self`.
 * @param {string} path - The path.
 * @param {string} kind - `freeze`, `seal` or `preventExtensions`.
 * @returns {boolean} Whether the node reads closed.
 */
export function close(path, kind) {
	const node = path.split(".").reduce((held, key) => held[key], self);
	Object[kind](node);
	return !Object.isExtensible(node);
}

/**
 * Hold the node at a dotted path of `self` from this call on, so a close made after its load lands on the reference
 * kept from before it.
 * @param {string} path - The path.
 * @returns {string} `"ok"`.
 */
export function hold(path) {
	held = path.split(".").reduce((node, key) => node[key], self);
	return "ok";
}

/**
 * Close the held node: `ok`, or the code of what it threw.
 * @param {string} kind - `freeze`, `seal` or `preventExtensions`.
 * @returns {string} The answer.
 */
export function closeHeld(kind) {
	try {
		Object[kind](held);
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Whether the held node still reads extensible.
 * @returns {boolean} Whether it does.
 */
export function heldExtensible() {
	return Object.isExtensible(held);
}
