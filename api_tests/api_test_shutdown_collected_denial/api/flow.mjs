/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_denial/api/flow.mjs
 *	@Date: 2026-12-02T23:45:41-08:00 (1796283941)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T23:51:21-08:00 (1796284281)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The leaves a probe runs: one that catches a permission-denied call and then makes a second api
 * operation in the same flow (the kept case, #1144), and the controls beside it — a caught denial with no second
 * operation, a second operation with no denial, and a caught denial followed by a plain `self` read.
 * @module api_test_shutdown_collected_denial.flow
 */
import { self } from "@cldmv/slothlet/runtime";

const safe = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
};

/**
 * Catches the call the rule denies, then makes a second api operation in the same flow.
 * @returns {Promise<{peek: string, ping: number}>} What the denial threw as and what the second call answered.
 */
export async function caughtThenCall() {
	const peek = await safe(() => self.secret.peek());
	const ping = await self.calls.ping();
	return { peek, ping };
}

/**
 * Catches the call the rule denies and makes no second api operation — the control.
 * @returns {Promise<{peek: string}>} What the denial threw as.
 */
export async function caughtOnly() {
	const peek = await safe(() => self.secret.peek());
	return { peek };
}

/**
 * Makes a second api operation with no denial — the control.
 * @returns {Promise<{ping: number}>} What the call answered.
 */
export async function callOnly() {
	const ping = await self.calls.ping();
	return { ping };
}

/**
 * Catches the call the rule denies, then reads `self` without calling anything — the control between the two.
 * @returns {Promise<{peek: string, kind: string}>} What the denial threw as and what the read saw.
 */
export async function caughtThenRead() {
	const peek = await safe(() => self.secret.peek());
	const kind = typeof self.calls;
	return { peek, kind };
}
