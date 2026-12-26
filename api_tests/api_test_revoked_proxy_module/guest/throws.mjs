/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_revoked_proxy_module/guest/throws.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:29:08-08:00 (1797967748)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's read of a member of a node it reads through `self`, for the #2001 ask rows.
 *
 * @description
 * The module walks `self` down `path`, reads the member `key` of the node it reached, and answers the error
 * the read threw as `Name: message`, or null when it answered — as the plain twin's read of the same member
 * of the same value throws the engine's own TypeError on a revoked Proxy.
 * @module api_tests/api_test_revoked_proxy_module/guest/throws
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export const throws = async (path, key) => {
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
	try {
		node[key];
		return null;
	} catch (error) {
		return `${error.name}: ${error.message}`;
	}
};
