/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1494_lazy_deny_read/sib/sib.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:17-08:00 (1798824797)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The sibling module the test mounts with api.add, denied under a rule on `sib.**`.
 * @module api_tests/api_test_1494_lazy_deny_read/sib/sib
 */

export const str = "SIB-SECRET";
export const box = { s: "SIB-SECRET" };
