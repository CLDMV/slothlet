/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2057_run_partial_define/api/data/data.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:01:23-08:00 (1798009283)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The node the run's partial definitions land on (#2057): `obj` holds nothing, so a member a run
 * defines on it is the run's own, and the second, partial definition must not replace what the first made.
 * @module api_tests/api_test_2057_run_partial_define/api/data/data
 */

/** The object the rows define on. */
export const obj = {};

/** An array node: a member a run defines on it is the run's own too. */
export const arr = [];
