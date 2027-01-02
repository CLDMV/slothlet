/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1646_nested_handed_caller/e/e.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:31-08:00 (1798824811)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Fixture for #1646: a runner re-exported from a file outside the api tree. */
export { argCall, argSlow } from "../../api_test_1646_nested_handed_caller_lib/impl.mjs";
