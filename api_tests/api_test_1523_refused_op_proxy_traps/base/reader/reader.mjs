/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1523_refused_op_proxy_traps/base/reader/reader.mjs
 *	@Date: 2026-12-30T13:00:17-08:00 (1798664417)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:01:52-08:00 (1798876912)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
let captured = null;
let tableNodes = null;
/** Captures the node once, as the issue's reader does. @returns {string} What was captured. */
export const capture = () => {
	captured = self.owner.p;
	return typeof captured;
};
/** Captures the plain objects and the Proxies the serialization table reads. @returns {void} Nothing. */
export const captureTable = () => {
	tableNodes = { d: self.owner.d, dT: self.owner.dT, px: self.owner.px, pxT: self.owner.pxT };
};
/**
 * Serializes each captured node once, clearing the trap log before each, so every log
 * attributes to its own serialization.
 * @returns {Promise<object>} One record per node: the answer and the traps that ran.
 */
export const tableRows = async () => {
	const out = {};
	for (const [name, node] of Object.entries(tableNodes)) {
		await self.owner.clearLog();
		let answer;
		try {
			answer = String(JSON.stringify(node));
		} catch (error) {
			answer = `REFUSED:${String(error.code ?? error.message)}`;
		}
		out[name] = { answer, traps: await self.owner.trapLog() };
	}
	return out;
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
	// The stale-state rows run before the freeze row: the module must still be able to add members to its own
	// Proxy's target, and a freeze the rows ran first would have taken that away.
	await run("preLate", () => captured.late);
	await run("lateJson", async () => {
		await self.owner.addLate();
		return JSON.stringify(captured);
	});
	await run("readLate", () => captured.late);
	await run("thenAwait", async () => {
		const settled = await captured;
		return typeof settled;
	});
	await run("freeze", () => Object.freeze(captured));
	await run("nodeRead1", () => self.owner.p);
	await run("nodeRead2", () => self.owner.p);
	return out;
};
