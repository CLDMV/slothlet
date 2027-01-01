/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_helper_identity/api/runner.mjs
 *	@Date: 2026-11-11T23:40:32-08:00 (1794469232)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:17-08:00 (1798824977)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that runs functions it is handed.
 * @module api_test_helper_identity.runner
 */

/**
 * Run a function and give back what it returns, or the code of the error it threw.
 * @param {Function} fn - The function.
 * @returns {Promise<*>} Its result, or an error code.
 * @example
 * await api.runner.call(() => 1); // 1
 */
export const call = async (fn) => {
	try {
		return await fn();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};
