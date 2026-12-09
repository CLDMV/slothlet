/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_calls/api/runner/runner.mjs
 *	@Date: 2026-12-09T07:21:34-08:00 (1796829694)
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
 * A module that runs a function and reports its result or its error code.
 * @module api_test_unloaded_reference_calls.runner
 */

/**
 * Run a function.
 * @param {Function} fn - The function to run.
 * @returns {Promise<*>} The result or the error code.
 */
export const call = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};
