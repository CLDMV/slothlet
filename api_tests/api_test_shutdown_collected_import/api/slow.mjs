/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_import/api/slow.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T07:14:46-08:00 (1796915686)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaves that start a dynamic `import()` and work the flow continues after they return: a leaf whose
 * import must not decide what a late continuation of its flow reads after the instance has shut down (#1139), one
 * that stays mid-call, and one that makes a permission-denied call after its import.
 * @module api_test_shutdown_collected_import.slow
 */
import { context, self } from "@cldmv/slothlet/runtime";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const safe = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
};

/**
 * Answers the flow's context as JSON.
 * @returns {string} The context.
 */
export function ctx() {
	try {
		return JSON.stringify({ ...context });
	} catch (error) {
		return "THREW " + (error.code ?? error.constructor.name);
	}
}

/**
 * Loads the file the URL names, then starts unawaited work that reads the flow's `self` and context when it runs —
 * on `globalThis.__late`, where the probe picks it up after the shutdown.
 * @param {string|null} url - The file to import (null skips the import: the control).
 * @param {Promise<void>} after - Settles when the late work may read (the probe resolves it once the reload or restart is done).
 * @returns {Promise<string>} "started" once the late work is scheduled.
 */
export async function importThenLate(url, after) {
	if (url) await import(url);
	globalThis.__late = (async () => {
		await after;
		return {
			selfType: await safe(() => typeof self.slow),
			peek: await safe(() => self.secret.peek()),
			leaf: await safe(() => self.slow.ctx())
		};
	})();
	globalThis.__late.catch(() => {});
	return "started";
}

/**
 * Loads the file the URL names, waits, and reads the flow — what a leaf that imports and then calls through `self`
 * answers, permission rules included.
 * @param {string} url - The file to import.
 * @param {number} ms - How long to wait after the import.
 * @returns {Promise<{ctx: string, peek: string}>} What the flow read.
 */
export async function importThenWait(url, ms) {
	await import(url);
	await sleep(ms);
	return { ctx: ctx(), peek: await safe(() => self.secret.peek()) };
}

/**
 * Stays mid-call: loads the file the URL names and does not return until the wait is over, so a shutdown while it
 * runs catches the call in flight.
 * @param {string} url - The file to import.
 * @param {number} ms - How long to stay in the call.
 * @returns {Promise<string>} "done" once the wait is over.
 */
export async function importThenSleep(url, ms) {
	await import(url);
	await sleep(ms);
	return "done";
}

/**
 * Makes the permission-denied call first, then loads the file the URL names — the order control for the denial
 * retainer (#1139).
 * @param {string} url - The file to import.
 * @returns {Promise<{ctx: string, peek: string}>} What the flow read.
 */
export async function denyThenImport(url) {
	const peek = await safe(() => self.secret.peek());
	await import(url);
	return { ctx: ctx(), peek };
}

/**
 * Loads the file the URL names, then makes the permission-denied call without catching it: the call rejects.
 * @param {string} url - The file to import.
 * @returns {Promise<string>} Never resolves normally; rejects with the denial.
 */
export async function importThenDenyUncaught(url) {
	await import(url);
	return self.secret.peek();
}

/**
 * Calls through `self` only — the control for the denial path: no import.
 * @returns {Promise<string>} What the call answered, or what it threw as.
 */
export async function ctxOnlyRead() {
	await sleep(1);
	return ctx();
}

export async function denyThenCtxOnly() {
	const peek = await safe(() => self.secret.peek());
	return { ctx: ctx(), peek };
}

export async function peekOnly() {
	return safe(() => self.secret.peek());
}
