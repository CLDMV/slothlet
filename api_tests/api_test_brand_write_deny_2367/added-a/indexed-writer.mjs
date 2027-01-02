/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_write_deny_2367/added-a/indexed-writer.mjs
 *	@Date: 2026-12-26T17:35:13-08:00 (1798335313)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T17:35:13-08:00 (1798335313)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export function apiIndexedWrite(api) {
	api.data.store.ta[0] = 7;
}

export function selfIndexedWrite() {
	self.data.store.ta[0] = 7;
}
