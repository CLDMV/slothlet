/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_routines_bad/initialize.mjs
 *	@Date: 2026-09-08T00:00:00-07:00 (1788850800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:32-08:00 (1798825172)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A routine contributor that always throws, mounted after `api_test_routines_good`
 * at the same namespace, to validate that a throwing contributor produces a named, attributable
 * `ROUTINE_FAILED` error without blocking a later contributor in the same chain — the routine
 * system is best-effort, not fail-fast (#341).
 * @module api_test_routines_bad.initialize
 * @memberof module:api_test_routines_bad
 */

/**
 * @function initialize
 * @memberof module:api_test_routines_bad
 * @throws {Error} Always — `"boom"`.
 */
export default function initialize() {
	throw new Error("boom");
}
