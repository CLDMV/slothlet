/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1627_merged_proxy_owner/merger/write/own/heldmap.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T09:39:32-08:00 (1797701972)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { types } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * Whether the data member of the frozen holder this module placed under the node reaches it as a view: the view
 * check asks the ownership walk the same question the write gate does, and the reader that owns the member's path
 * holds the member itself (#1627). The holder is awaited first, so a lazy load is settled before the member is
 * read: an unloaded member is a waiting stand-in for every reader, whichever walk answers.
 * @returns {Promise<boolean>} `types.isMap` of the member as this module reads it.
 */
export const heldmap = async () => {
	await self.owner.store.conn.own.data;
	return types.isMap(self.owner.store.conn.own.data.map);
};
