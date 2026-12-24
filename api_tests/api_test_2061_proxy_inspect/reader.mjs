/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2061_proxy_inspect/reader.mjs
 *	@Date: 2026-12-22T03:37:36-08:00 (1797939456)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T04:22:06-08:00 (1797942126)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export function showModule() {
	const text = util.inspect(self.px);
	return { text, log: [...self.px.log] };
}
