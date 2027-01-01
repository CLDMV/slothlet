/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_brand_gaps/api/maker.mjs
 *	@Date: 2026-12-01T07:08:47-08:00 (1796137727)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:40-08:00 (1798825180)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that constructs the `kinds` classes through `self` and runs the fixture's steps on the
 * instances, through the member path and as brand calls.
 * @module api_test_run_brand_gaps.maker
 */
import { self } from "@cldmv/slothlet/runtime";
import { runInstanceRows } from "../lib/rows.mjs";

/**
 * Run every instance row on the classes read through `self`.
 * @returns {Promise<object>} What each step answered (see `runInstanceRows`).
 */
export async function instances() {
	await self.kinds.ready();
	return runInstanceRows(self.kinds);
}
