/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_shared/api/dflt/dflt.mjs
 *	@Date: 2026-12-25T18:00:00-08:00 (1798250400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:00:00-08:00 (1798250400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file with named exports beside its object default, whose object another file holds.
 * @module api_tests/api_test_2287_own_variable_shared/api/dflt/dflt
 */

const held = { a: 1 };
globalThis.__shared2287 = { ...globalThis.__shared2287, dflt: held };

export default held;

/** A named value beside the default. */
export const extra = 5;

/**
 * A named function beside the default.
 * @returns {number} Six.
 */
export function fn() {
	return 6;
}
