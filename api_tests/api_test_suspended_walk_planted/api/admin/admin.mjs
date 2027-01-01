/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_suspended_walk_planted/api/admin/admin.mjs
 *	@Date: 2026-12-08T03:28:25-08:00 (1796729305)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:02-08:00 (1798825262)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The suspended callee for the planted-file guard. Its `hold` stays suspended until the test releases
 * the gate, so the walk resolves frames while a call of this module is on the stack.
 *
 * @module api_tests/api_test_suspended_walk_planted/api/admin/admin
 */

/**
 * Hold a call on a gate the test controls.
 * @param {Promise<void>} gate - The gate the test resolves to release the call.
 * @returns {Promise<string>} What the call answers once released.
 */
export async function hold(gate) {
	await gate;
	return "held";
}

/**
 * Run a function as this module's own code, the control leg.
 * @param {function(): *} fn - The function to run.
 * @returns {*} What the function answers.
 */
export function apply(fn) {
	return fn();
}
