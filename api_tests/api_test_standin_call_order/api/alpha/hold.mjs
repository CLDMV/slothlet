/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_standin_call_order/api/alpha/hold.mjs
 *	@Date: 2026-12-05T04:18:12-08:00 (1796473092)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-05T04:39:26-08:00 (1796474366)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Hold until the promise handed in settles, and answer with what it settles with: the caller of the node waits on
 * another call's promise it did not make itself (see the call-ordering suite).
 * @param {Promise<*>} promise - The promise to wait for.
 * @returns {Promise<*>} What the promise settles with.
 */
export async function hold(promise) {
	return await promise;
}
