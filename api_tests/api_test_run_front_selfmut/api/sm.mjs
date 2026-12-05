/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_selfmut/api/sm.mjs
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
 * @fileoverview A default-object file whose object a timer and a function it returned mutate.
 * @module api_tests/api_test_run_front_selfmut/api/sm
 */

const state = {
	m: new Map([["orig", 1]]),
	/**
	 * Replace the `Map` the object holds from a timer, after the call is done.
	 * @param {number} ms - The timer's delay.
	 * @returns {boolean} True.
	 */
	later(ms) {
		setTimeout(() => {
			state.m = new Map([["timer", 1]]);
		}, ms);
		return true;
	},
	/**
	 * Return a function that replaces the `Map` the object holds when it is called.
	 * @returns {function(): boolean} The function.
	 */
	maker() {
		return () => {
			state.m = new Map([["made", 1]]);
			return true;
		};
	}
};

export default state;
