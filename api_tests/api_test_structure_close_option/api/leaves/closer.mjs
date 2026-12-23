/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/api/leaves/closer.mjs
 *	@Date: 2026-12-12T13:18:11-08:00 (1797110291)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:18:11-08:00 (1797110291)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that closes api nodes from inside a call, through `self`, and one that keeps what it was handed.
 * @module api_test_structure_close_option.leaves.closer
 */

import { self } from "@cldmv/slothlet/runtime";

/** What a call kept for a later one. */
let kept = null;

/**
 * The node at a dotted path of `self` (the empty path is `self`).
 * @param {string} path - The path.
 * @returns {object} The node.
 */
function pick(path) {
	return path === "" ? self : path.split(".").reduce((node, key) => node[key], self);
}

/**
 * What a change answers: `ok`, or the code (or name and message) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
function answer(change) {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Close a node of `self`.
 * @param {string} path - The node.
 * @param {string} kind - `freeze`, `seal`, `preventExtensions` or `reflect`.
 * @returns {string} The answer.
 */
export function close(path, kind) {
	return answer(() => (kind === "reflect" ? Reflect.preventExtensions(pick(path)) : Object[kind](pick(path))));
}

/**
 * Define a member of a node of `self`.
 * @param {string} path - The node.
 * @param {string} name - The member.
 * @param {object} descriptor - The definition.
 * @returns {string} The answer.
 */
export function define(path, name, descriptor) {
	return answer(() => Object.defineProperty(pick(path), name, descriptor));
}

/**
 * Keep a node of `self` for a later call.
 * @param {string} path - The node.
 * @returns {boolean} True.
 */
export function keep(path) {
	kept = pick(path);
	return true;
}

/**
 * Close the node a call kept before.
 * @param {string} kind - `freeze`, `seal` or `preventExtensions`.
 * @returns {string} The answer.
 */
export function closeKept(kind) {
	return answer(() => Object[kind](kept));
}
