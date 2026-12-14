/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json_walk_cycle/api/data/data.mjs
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
 * @fileoverview An object that holds itself.
 * @module api_test_run_json_walk_cycle/api/data/data
 */

/** An object no row's write touches. */
export const other = { o: 1 };

/** An object that holds itself. */
export const cyc = {};
cyc.self = cyc;
