/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1368_run_arg_write/api/user/user.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T03:10:11-08:00 (1798197011)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Adds to the object the data module keeps, through the module's own read of it.
 * @module api_test_1368_run_arg_write.user
 */

import { self } from "@cldmv/slothlet/runtime";

export async function change() {
	const k = await self.data.getKept();
	k.n = 5;
}

export async function same(v) {
	const k = await self.data.getKept();
	return k === v;
}

export async function hand() {
	const made = { n: 1 };
	await self.data.keep(made);
}
