/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_revoked_proxy_module/guest/map.mjs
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
 * @fileoverview A module's `util.inspect` of a `Map` member's value, for the #2001 rows.
 *
 * @description
 * The module walks `self` down `path`, asks the `Map` it reaches for `key`'s value, and answers the
 * rendering `util.inspect` prints for it, as the plain twin's read of the same value prints.
 * @module api_tests/api_test_revoked_proxy_module/guest/map
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const map = async (path, key, options) => {
	let node = self;
	for (const part of path.split(".")) {
		node = node[part];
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
	return String(util.inspect(node.get(key), options ?? {}));
};
