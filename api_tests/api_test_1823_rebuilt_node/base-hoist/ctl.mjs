/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_rebuilt_node/base-hoist/ctl.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Another file, which writes to a node through `self`.
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `level` on the node at a path.
 * @param {string[]} keys - The path.
 * @returns {void}
 */
export function write(keys) {
	let node = self;
	for (const key of keys) node = node[key];
	node.level = 5;
}
