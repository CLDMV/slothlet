/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run/f/act.mjs
 *	@Date: 2026-12-12T05:00:44-08:00 (1797080444)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:05-08:00 (1798825205)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call that stays pending until the host opens its gate (`globalThis.__gate`).
 * @module api_test_self_in_host_run/f/act
 */

/**
 * Wait for the gate.
 * @returns {Promise<number>} 1.
 */
export async function slow() {
	await globalThis.__gate;
	return 1;
}
