/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1509_caller_places/g/g.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T04:01:45-08:00 (1797595305)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Another module: calls back the function handed to it inside its own call. */
export const run = (fn) => fn();
