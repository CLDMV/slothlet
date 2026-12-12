/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run/f/act.mjs
 *	@Date: 2026-12-12T09:00:00-08:00 (1797094800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:00:00-08:00 (1797094800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call that stays pending for a while.
 * @module api_test_self_in_host_run/f/act
 */

/**
 * Wait.
 * @returns {Promise<number>} 1.
 */
export async function slow() {
	await new Promise((resolve) => setTimeout(resolve, 60));
	return 1;
}
