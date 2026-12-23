/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1464_node/w/w.mjs
 *	@Date: 2026-12-23T13:56:54-08:00 (1798063014)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T13:58:03-08:00 (1798063083)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Store a value on the api, as module code does.
 * @param {string} key - The member of the api root.
 * @param {*} value - What to store.
 * @returns {void}
 */
export function put(key, value) {
	self[key] = value;
}

/**
 * Store a value on a member of the api.
 * @param {string} key - The member of the api root.
 * @param {string} member - The member of that member.
 * @param {*} value - What to store.
 * @returns {void}
 */
export function putBelow(key, member, value) {
	self[key][member] = value;
}

/**
 * Freeze the node at a path of the api, as module code does.
 * @param {...string} path - The path of keys below the api root.
 * @returns {string} "closed" or the error code.
 */
export function freezeAt(...path) {
	let node = self;
	for (const key of path) node = node[key];
	try {
		Object.freeze(node);
		return "closed";
	} catch (error) {
		return error.code ?? error.name;
	}
}
