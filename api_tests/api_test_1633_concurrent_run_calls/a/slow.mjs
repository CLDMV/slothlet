/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1633_concurrent_run_calls/a/slow.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:27-08:00 (1798824807)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Fixture for #1633: a leaf that is still pending when code resumed after one tick runs. */
export const slow = async () => {
	for (let i = 0; i < 5; i++) await null;
	return 42;
};
