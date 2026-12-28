/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable/api/late/late.mjs
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:30:00-08:00 (1798057800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no row touches until the row's own call: in lazy mode that call loads it.
 * @module api_tests/api_test_2287_own_variable/api/late/late
 */

export const acc = { count: 1 };

/**
 * Change nothing; a call into this file.
 * @returns {number} Zero.
 */
export function noop() {
	return 0;
}

/**
 * Make a change through the module's own variable.
 * @returns {number} Zero.
 */
export function ch() {
	acc.count = 9;
	return 0;
}
