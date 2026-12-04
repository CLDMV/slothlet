/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_selfmut/api/px.mjs
 *	@Date: 2026-12-02T06:00:00-08:00 (1796220000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T06:00:00-08:00 (1796220000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An ESM file whose exported object is the module's own `Proxy`, which the segment check cannot resolve
 * (#981): the front stands for what the Proxy holds now, whatever it was when the front was made.
 * @module api_tests/api_test_run_front_selfmut/api/px
 */

const target = { m: new Map([["orig", 1]]) };

/** The module's own Proxy over the object its function mutates. */
export const state = new Proxy(target, {});

/**
 * Replace the `Map` the Proxy's target holds, on a timer.
 * @returns {boolean} True.
 */
export function later() {
	setTimeout(() => {
		target.m = new Map([["px", 1]]);
	}, 2);
	return true;
}
