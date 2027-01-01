/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1738_2380_lazy_deny/held/sub.mjs
 *	@Date: 2026-12-26T21:59:55-08:00 (1798351195)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:40-08:00 (1798824820)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that default-exports an instance of an array subclass (#2380).
 * @module api_tests/api_test_1738_2380_lazy_deny/held/sub
 */
class List extends Array {}

/** The list the module exports. */
export default new List(1, 2);
