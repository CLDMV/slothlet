/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_brand_gaps/api/maker.mjs
 *	@Date: 2026-12-01T07:08:47-08:00 (1796137727)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T07:19:59-08:00 (1796138399)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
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
