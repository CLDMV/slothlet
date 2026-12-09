/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_calls/api/other/other.mjs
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
 * A module that holds a call open until a gate settles.
 * @module api_test_unloaded_reference_calls.other
 */

/**
 * Wait for the gate.
 * @param {Promise<*>} gate - The gate.
 * @returns {Promise<string>} "held".
 */
export const hold = async (gate) => {
	await gate;
	return "held";
};
