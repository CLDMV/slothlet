/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_selfmut/api/esm.mjs
 *	@Date: 2026-12-02T03:54:45-08:00 (1796212485)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T04:01:49-08:00 (1796212909)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An ESM file whose exported object a sibling call mutates, and one a timer mutates.
 * @module api_tests/api_test_run_front_selfmut/api/esm
 */

/** The object the file's functions mutate through the module's own variable. */
export const state = { m: new Map([["orig", 1]]) };

/**
 * Replace the `Map` `state` holds with one of its own.
 * @returns {boolean} True.
 */
export function swap() {
	state.m = new Map([["swapped", 1]]);
	return true;
}

/**
 * Replace the `Map` `state` holds from a timer, after the call is done.
 * @returns {boolean} True.
 */
export function swapAsyncLater() {
	setTimeout(() => {
		state.m = new Map([["later", 1]]);
	}, 5);
	return true;
}
