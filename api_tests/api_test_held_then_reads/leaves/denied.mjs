/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_held_then_reads/leaves/denied.mjs
 *	@Date: 2026-12-12T03:00:00-08:00 (1797073200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:00:00-08:00 (1797073200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** @fileoverview A leaf that touches a folder's `then`. @module api_test_held_then_reads.leaves.denied */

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
 * Read a folder's `then` the way asked.
 * @param {string} path - The folder, as `ns.inner`.
 * @param {string} how - `direct`, `heir`, or `await`.
 * @returns {Promise<*>} What it reads.
 */
export async function read(path, how) {
	return reading(path, how);
}

/**
 * The same read, by a leaf of the same module the rules do not name.
 * @param {string} path - The folder.
 * @param {string} how - `direct`, `heir`, or `await`.
 * @returns {Promise<*>} What it reads.
 */
export async function readOk(path, how) {
	return reading(path, how);
}

/**
 * Read it.
 * @param {string} path - The folder.
 * @param {string} how - How.
 * @returns {Promise<*>} The value.
 */
async function reading(path, how) {
	const node = pick(path);
	if (how === "heir") return Object.create(node).then;
	if (how === "await") return (await node).then;
	return node.then;
}
