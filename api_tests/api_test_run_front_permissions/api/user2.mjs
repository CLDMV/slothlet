/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_permissions/api/user2.mjs
 *	@Date: 2026-12-02T07:30:00-08:00 (1796225400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T07:30:00-08:00 (1796225400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module the host hands code to, which runs it inside its own call (#597).
 * @module api_tests/api_test_run_front_permissions/api/user2
 */

/**
 * Run the function the caller handed over.
 * @param {function(): *} fn - The code.
 * @returns {*} What it answered.
 */
export function callWith(fn) {
	return fn();
}
