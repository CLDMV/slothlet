/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_bench/api/user/user.mjs
 *	@Date: 2026-12-20T21:25:20-08:00 (1797830720)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:14-08:00 (1797832334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module reader the cost benchmark reads and calls a module Proxy node through: each route holds the node once
 * and runs the operation in a loop, so the loop measures the read or the call and not the hold (api_tests lane
 * g-1436q, item 8).
 * @module api_test_module_proxy_bench.api.user.user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Reads `o` of the node `n` times, as the module reader.
 * @param {number} n - The reads.
 * @returns {Promise<number>} The reads that answered an object.
 */
export async function readLoop(n) {
	const node = await self.px;
	let seen = 0;
	for (let i = 0; i < n; i++) if (node.o !== undefined) seen++;
	return seen;
}

/**
 * Calls the node `n` times, as the module reader.
 * @param {number} n - The calls.
 * @returns {Promise<number>} The calls that answered.
 */
export async function callLoop(n) {
	const node = await self.pcx;
	let seen = 0;
	for (let i = 0; i < n; i++) if (node() === "called") seen++;
	return seen;
}
