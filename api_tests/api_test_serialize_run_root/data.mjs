/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_run_root/data.mjs
 *	@Date: 2026-12-22T09:00:00-08:00 (1797958800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T09:00:00-08:00 (1797958800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain data with a member each of two files may not read and no `toJSON` of its own, in the root module.
 * @module api_test_serialize_run_root/data
 */

/** The data the two files read. */
export const snap = { a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } };
