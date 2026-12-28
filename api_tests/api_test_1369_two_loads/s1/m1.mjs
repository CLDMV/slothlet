/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_two_loads/s1/m1.mjs
 *	@Date: 2026-12-25T11:33:58-08:00 (1798227238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T11:33:58-08:00 (1798227238)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// Held open until the test releases it, so that the load stays pending.
await new Promise((resolve) => (globalThis.twoLoadGates ??= []).push(resolve));

/** @returns {number} Which of the two files this is. */
export function f() {
	return 1;
}
