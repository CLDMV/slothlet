/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_kept/api/data.mjs
 *	@Date: 2026-12-01T21:56:46-08:00 (1796191006)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T22:08:03-08:00 (1796191683)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The value the host reads as a front in a run that has a tree of its own, and keeps past the
 * instance's end.
 * @module api_tests/api_test_run_front_kept/api/data
 */

export const map = new Map([["a", 1]]);

/**
 * The plain object the host reads as a held front in a run that has a tree of its own, and drops with the run.
 * @type {Map<string, object>}
 */
export const holder = new Map([["o", { x: 1 }]]);
