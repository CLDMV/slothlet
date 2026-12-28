/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_write_deny_2367/added-a/symbol-reader.mjs
 *	@Date: 2026-12-28T08:55:59-08:00 (1798476959)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T09:16:34-08:00 (1798478194)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export function readSym() {
	const m = self.data.kit.symBox[Symbol.for("kit.map")];
	return m ? m.size : -1;
}

export function readSymApi(api) {
	const m = api.data.kit.symBox[Symbol.for("kit.map")];
	return m ? m.size : -1;
}
