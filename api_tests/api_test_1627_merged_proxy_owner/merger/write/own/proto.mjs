/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/merger/write/own/proto.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T09:39:33-08:00 (1797701973)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { types } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * Whether the prototype of the class this module placed under the node reaches it as a handle: the
 * prototype-handle gate asks the ownership walk the same question the write gate does, and the module that owns
 * the class's path holds the prototype itself, not a handle (#1627). The class is awaited first, so a lazy load is
 * settled before the prototype is read: an unloaded class is a waiting stand-in for every reader, whichever walk
 * answers.
 * @returns {Promise<boolean>} `types.isProxy` of the prototype as this module reads it.
 */
export const proto = async () => {
	await self.owner.store.conn.own.Klass;
	return types.isProxy(self.owner.store.conn.own.Klass.prototype);
};
