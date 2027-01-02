/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_edges/api/writer/writer.mjs
 *	@Date: 2026-12-12T00:50:00-08:00 (1797065400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:12-08:00 (1798824972)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module a run mounts, whose code writes through an object inheriting from a node of the instance's tree.
 * @module api_test_heir_edges.api.writer.writer
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write the setter through an object inheriting from `self.data.obj`.
 * @returns {string} `accepted` when it did not throw.
 */
export function go() {
	Object.create(self.data.obj).sx = "CHANGED";
	return "accepted";
}
