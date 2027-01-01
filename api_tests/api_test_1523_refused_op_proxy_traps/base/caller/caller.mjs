/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1523_refused_op_proxy_traps/base/caller/caller.mjs
 *	@Date: 2026-12-30T13:00:17-08:00 (1798664417)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:17:09-08:00 (1798679829)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
/**
 * Runs each operation against the parent whose members are denied, clearing the trap log before each.
 * @returns {Promise<object>} One record per operation: the answer and the traps that ran.
 */
export const rows = async () => {
	const out = {};
	const run = async (name, fn) => {
		await self.host.clearLog();
		let answer;
		try {
			answer = String(await fn());
		} catch (error) {
			answer = `REFUSED:${String(error.code ?? error.message)}`;
		}
		out[name] = { answer, traps: await self.host.trapLog() };
	};
	await run("readFn", () => self.host.parent.fn);
	await run("readFn2", () => self.host.parent.fn);
	await run("callFn", () => self.host.parent.fn(1));
	return out;
};
