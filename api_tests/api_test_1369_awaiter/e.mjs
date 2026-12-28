/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_awaiter/e.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @param {function(): void} run - A function another module hands on, run in this call.
 * @returns {void}
 */
export function runs(run) {
	run();
}
/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {Promise<string>} What `c` gives for it.
 */
export async function callsC(op, route) {
	return await self.c.withCb(op, route, () => {});
}
