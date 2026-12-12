/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_fnfolder/leaves/closer.mjs
 *	@Date: 2026-12-12T09:53:53-08:00 (1797098033)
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
 * @fileoverview A leaf that closes a node of the api through `self`.
 * @module api_test_structure_close_fnfolder.leaves.closer
 */

import { self } from "@cldmv/slothlet/runtime";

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
