/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_unloaded/leaves/closer.mjs
 *	@Date: 2026-12-12T08:53:11-08:00 (1797094391)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that deletes a member of a folder, closes it, or lists it, for the rows where one party deletes and another closes.
 * @module api_test_structure_close_unloaded.leaves.closer
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The folder at a dotted path of `self`.
 * @param {string} path - The path.
 * @returns {object} The folder.
 */
function pick(path) {
	return path.split(".").reduce((node, key) => node[key], self);
}

/**
 * Delete a member of a folder.
 * @param {string} path - The folder.
 * @param {string} key - The member.
 * @returns {boolean} Whether it went.
 */
export function remove(path, key) {
	return delete pick(path)[key];
}

/**
 * Close a folder.
 * @param {string} path - The folder.
 * @param {string} kind - `freeze`, `seal` or `preventExtensions`.
 * @returns {boolean} Done.
 */
export function close(path, kind) {
	Object[kind](pick(path));
	return true;
}

/**
 * List a folder's own keys.
 * @param {string} path - The folder.
 * @returns {Array<string>} The keys.
 */
export function list(path) {
	return Reflect.ownKeys(pick(path)).map(String);
}

/**
 * How closed a folder reads.
 * @param {string} path - The folder.
 * @returns {{frozen: boolean, sealed: boolean, extensible: boolean}} Whether it reads frozen, sealed, and open to extension.
 */
export function state(path) {
	const node = pick(path);
	return { frozen: Object.isFrozen(node), sealed: Object.isSealed(node), extensible: Object.isExtensible(node) };
}
