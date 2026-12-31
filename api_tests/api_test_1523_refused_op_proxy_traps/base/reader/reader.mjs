/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1523_refused_op_proxy_traps/base/reader/reader.mjs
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
let captured = null;
/** Captures the node once, as the issue's reader does. @returns {string} What was captured. */
export const capture = () => {
	captured = self.owner.p;
	return typeof captured;
};
/**
 * Runs each operation on the captured node, clearing the trap log before each, so every log
 * attributes to its own operation.
 * @returns {Promise<object>} One record per operation: the answer and the traps that ran.
 */
export const rows = async () => {
	const out = {};
	const run = async (name, fn) => {
		await self.owner.clearLog();
		let answer;
		try {
			answer = String(await fn());
		} catch (error) {
			answer = `REFUSED:${String(error.code ?? error.message)}`;
		}
		out[name] = { answer, traps: await self.owner.trapLog() };
	};
	await run("string", () => String(captured));
	await run("json", () => JSON.stringify(captured));
	await run("readG", () => captured.g);
	await run("freeze", () => Object.freeze(captured));
	await run("nodeRead1", () => self.owner.p);
	await run("nodeRead2", () => self.owner.p);
	return out;
};
