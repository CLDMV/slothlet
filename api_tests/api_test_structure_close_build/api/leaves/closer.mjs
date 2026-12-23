/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_build/api/leaves/closer.mjs
 *	@Date: 2026-12-12T13:19:39-08:00 (1797110379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:19:39-08:00 (1797110379)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf that closes api nodes from inside a call, through `self`.
 * @module api_test_structure_close_build.leaves.closer
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The node at a dotted path of `self` (the empty path is `self`).
 * @param {string} path - The path.
 * @returns {object} The node.
 */
function pick(path) {
	return path === "" ? self : path.split(".").reduce((node, key) => node[key], self);
}

/**
 * Close a node of `self`, or define a fixed member on it.
 * @param {string} path - The node.
 * @param {string} kind - `freeze`, `seal`, `preventExtensions` or `define`.
 * @returns {string} `ok`, or the code (or name and message) of what it threw.
 */
export function close(path, kind) {
	try {
		if (kind === "define") Object.defineProperty(pick(path), "fixedA", { value: 1, configurable: false });
		else Object[kind](pick(path));
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}
