/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_held_then_reads/leaves/writer.mjs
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

/** @fileoverview A leaf that touches a folder's `then`. @module api_test_held_then_reads.leaves.writer */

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
 * Write a `then` on a folder.
 * @param {string} path - The folder, as `ns.inner`.
 * @param {*} value - The value.
 * @returns {string} Done.
 */
export function write(path, value) {
	pick(path).then = value;
	return "done";
}

/**
 * Read the `then` back.
 * @param {string} path - The folder.
 * @returns {*} What it reads.
 */
export function read(path) {
	return pick(path).then;
}
