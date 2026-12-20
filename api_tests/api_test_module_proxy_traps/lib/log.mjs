/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/lib/log.mjs
 *	@Date: 2026-12-19T17:22:18-08:00 (1797729738)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:04:09-08:00 (1797732249)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The record of the traps the module's own Proxy (`rpx`) runs, shared by the api file and the test that reads it. The
 * api file's copy of this module is loaded apart from the test's, so the record is kept on the global object under a
 * registered symbol, which both copies reach.
 * @module api_test_module_proxy_traps.lib.log
 */

const KEY = Symbol.for("slothlet.test.module-proxy-traps.calls");

/**
 * Each trap the Proxy ran, as `trap:key`.
 * @type {Array<string>}
 */
export const calls = (globalThis[KEY] ??= []);

/**
 * Note a trap call.
 * @param {string} trap - The trap.
 * @param {PropertyKey} [key] - The key it ran for.
 * @returns {void}
 */
export function note(trap, key) {
	calls.push(key === undefined ? trap : `${trap}:${String(key)}`);
}

/**
 * Empty the record.
 * @returns {void}
 */
export function reset() {
	calls.length = 0;
}
