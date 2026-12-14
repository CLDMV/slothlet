/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk_wide/api/data/data.mjs
 *	@Date: 2026-12-14T00:00:00-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Trees too big to load for every row of `json-run-view-walk`: the rows that need one build a fixture of their own and shut it down.
 * @module api_test_run_json_walk_wide/api/data/data
 */

/** An object no row's write touches. */
export const other = { o: 1 };

/** An object of twenty-one thousand members that are objects (more than the old walk looked through); no row's write touches it. */
export const wide = Object.fromEntries(Array.from({ length: 21000 }, (_, index) => [`k${index}`, { v: index }]));

/** An object of thirty thousand plain members; no row's write touches it. */
export const flat = Object.fromEntries(Array.from({ length: 30000 }, (_, index) => [`k${index}`, index]));
