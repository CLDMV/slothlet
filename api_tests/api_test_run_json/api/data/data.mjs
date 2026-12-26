/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_json/api/data/data.mjs
 *	@Date: 2026-12-12T23:29:21-08:00 (1797146961)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:06:45-08:00 (1797772005)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** The object the run's rows write and serialize (#1367). */
export const obj = { x: 7, deep: { a: 1 }, list: [1, 2] };

/** An object whose own `toJSON` decides what serializing it gives: the module's code, not the framework's. */
export const marked = { n: 1, toJSON: () => ({ own: true }) };
