/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_two_loads/a.mjs
 *	@Date: 2026-12-25T11:33:58-08:00 (1798227238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:33:58-08:00 (1798227238)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** @returns {Promise<*>} What awaiting `b.microtaskThen()` inside this call gives. */
export async function go() {
	return await self.b.microtaskThen();
}

/** @returns {Promise<*>} What awaiting `b.vaultThen()` inside this call gives. */
export async function vault() {
	return await self.b.vaultThen();
}
