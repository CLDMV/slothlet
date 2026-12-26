/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_revoked_proxy_module/guest/descriptor.mjs
 *	@Date: 2026-12-21T19:35:00-08:00 (1797910500)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:50:26-08:00 (1797929426)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's descriptor ask of a node's member, for the #2001 rows.
 *
 * @description
 * The module walks `self` down `path` and answers the members the descriptor `prop` holds, as the plain
 * twin's `Object.getOwnPropertyDescriptor` of the same member does: the ask itself must not throw on a
 * value holding a revoked Proxy.
 * @module api_tests/api_test_revoked_proxy_module/guest/descriptor
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const descriptor = async (path, prop) => {
	let node = self;
	for (const key of path.split(".")) {
		node = node[key];
		if (util.types.isPromise(node)) node = await node;
		else {
			try {
				if (node instanceof Promise) node = await node;
			} catch {
				// A value revoked after it was held answers nothing, the chain walk among the asks (#2001): it
				// is no promise, as one that answers nothing is none.
			}
		}
	}
	const found = Object.getOwnPropertyDescriptor(node, prop);
	return found === undefined ? "none" : Object.keys(found).join(",");
};
