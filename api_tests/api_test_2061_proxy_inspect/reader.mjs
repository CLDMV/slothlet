/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2061_proxy_inspect/reader.mjs
 *	@Date: 2026-12-22T03:37:36-08:00 (1797939456)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:06-08:00 (1798824846)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export function showModule() {
	const text = util.inspect(self.px);
	return { text, log: [...self.px.log] };
}
