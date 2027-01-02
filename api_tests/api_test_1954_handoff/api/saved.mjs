/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/saved.mjs
 *	@Date: 2027-01-02T01:48:57-08:00 (1798883337)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T01:50:20-08:00 (1798883420)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#2762): a file importing the helper that keeps a function (see `lib/keeper.mjs`). Its name
 * sorts after `rootc.cjs`, so an eager reload loads that file first.
 * @module api_test_1954_handoff.saved
 */
import { loaded } from "../lib/keeper.mjs";

/**
 * Whether the helper loaded.
 * @returns {boolean} True.
 * @example
 * api.saved.ready(); // true
 */
export function ready() {
	return loaded;
}
