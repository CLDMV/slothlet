/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_supplied_rule_ceiling/runner/ops.mjs
 *	@Date: 2026-11-25T01:38:18-08:00 (1795599498)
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
 * @fileoverview A module that runs the code its caller hands it.
 * @module api_test_supplied_rule_ceiling/runner/ops
 */

/**
 * Run a function the caller supplied.
 * @param {Function} fn - The caller's function.
 * @returns {*} What it returned.
 */
export function run(fn) {
	return fn();
}
