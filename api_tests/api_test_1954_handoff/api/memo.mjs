/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/memo.mjs
 *	@Date: 2027-01-02T04:01:59-08:00 (1798891319)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:31:41-08:00 (1798893101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { createRequire } from "node:module";

/**
 * Load the two packages for the first time in this module's call, the ES module under the tag that keeps the load its
 * own in the process.
 * @param {string} tag - The tag the ES module's load carries.
 * @returns {Promise<number>} What the load gave.
 */
export const load = async (tag) => {
	createRequire(import.meta.url)("pm");
	await import(new URL(`../node_modules/pn/i.mjs?i=${tag}`, import.meta.url).href);
	return 1;
};
