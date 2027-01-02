/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_uwb_root_inspect/peek.mjs
 *	@Date: 2026-11-25T01:43:40-08:00 (1795599820)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:23-08:00 (1798825283)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that shows the api root through `self`.
 */
import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * What `util.inspect` shows of `self`.
 * @returns {string} The text.
 */
export function inspectSelf() {
	return util.inspect(self, { depth: 0 });
}
