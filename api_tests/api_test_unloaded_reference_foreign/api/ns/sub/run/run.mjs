/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/ns/sub/run/run.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:24:52-08:00 (1796833492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
/**
 * A function node that runs a function it is handed.
 * @module api_test_unloaded_reference_foreign.ns.sub.run
 */

/**
 * Run a function.
 * @param {Function} fn - The function.
 * @returns {*} What it returns.
 */
export default function run(fn) {
	return fn();
}
