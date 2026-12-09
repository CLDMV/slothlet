/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_host_run_closure/api/alpha/alpha.mjs
 *	@Date: 2026-12-09T07:21:20-08:00 (1796829680)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:33-08:00 (1796831313)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Leaves a closure on a global for the host to pick up and run itself; nothing is handed back through slothlet.
 * The closure is code of this module, run by the host.
 * @module api_test_unloaded_host_run_closure.alpha
 */

const KEY = "__unloadedHostRunClosure";

/**
 * Store a synchronous closure that calls `ref`.
 * @param {Function} ref - A reference the host read.
 * @returns {string} "ok".
 */
export const give = (ref) => {
	globalThis[KEY] = () => ref();
	return "ok";
};

/**
 * Store a synchronous closure that reads `ref.setting`.
 * @param {object} ref - A node reference the host read.
 * @returns {string} "ok".
 */
export const read = (ref) => {
	globalThis[KEY] = () => ref.setting;
	return "ok";
};
