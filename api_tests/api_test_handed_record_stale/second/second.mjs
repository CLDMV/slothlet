/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handed_record_stale/second/second.mjs
 *	@Date: 2026-12-03T02:56:20-08:00 (1796295380)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:08-08:00 (1798824968)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";

export const take = (obj) => {
	obj.n += 1;
	return { proxy: util.types.isProxy(obj), n: obj.n };
};
