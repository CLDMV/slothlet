/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_put_back_keys/r/act.mjs
 *	@Date: 2026-12-20T02:35:55-08:00 (1797762955)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:46:35-08:00 (1797785195)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that writes a member of `self` the ways the put-back rows need, at any path: the put-back rows
 * at key names a plain object inherits (`toString`, `valueOf`, ...), at the top of the api and below it. A path is the
 * member's dotted api path (`toString`, `box.toString`), written as `self[path]`.
 * @module api_test_put_back_keys/r/act
 */

import { self } from "@cldmv/slothlet/runtime";

// What the module kept of each member, to put back later.
const kept = new Map();

/**
 * The node holding a member, and the member's key.
 * @param {string} key - The member's dotted api path.
 * @returns {[object, string]} The holder and the last segment.
 */
function at(key) {
	const parts = key.split(".");
	let holder = self;
	for (let index = 0; index < parts.length - 1; index++) holder = holder[parts[index]];
	return [holder, parts[parts.length - 1]];
}

/**
 * Store a value at a member.
 * @param {string} key - The member's dotted api path.
 * @param {*} value - The value.
 * @returns {boolean} True once stored.
 */
export function set(key, value) {
	self[key] = value;
	return true;
}

/**
 * Keep the node a member holds now.
 * @param {string} key - The member's dotted api path.
 * @returns {boolean} True once kept.
 */
export function keep(key) {
	const [holder, last] = at(key);
	kept.set(key, holder[last]);
	return true;
}

/**
 * Store what was kept at a member.
 * @param {string} key - The member's dotted api path.
 * @returns {boolean} True once stored.
 */
export function restore(key) {
	self[key] = kept.get(key);
	return true;
}

/**
 * Delete a member.
 * @param {string} key - The member's dotted api path.
 * @returns {boolean} True once deleted.
 */
export function remove(key) {
	const [holder, last] = at(key);
	delete holder[last];
	return true;
}
