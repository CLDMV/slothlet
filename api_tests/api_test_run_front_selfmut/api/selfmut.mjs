/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_selfmut/api/selfmut.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:54:46-08:00 (1796201686)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose own exported object its own code mutates, as module state does (#757).
 * @module api_tests/api_test_run_front_selfmut/api/selfmut
 */

const state = {
	m: new Map([["orig", 1]]),
	swap() {
		state.m = new Map([["swapped", 1]]);
		return true;
	},
	async swapAsync() {
		state.m = new Map([["swappedAsync", 1]]);
		return true;
	}
};

export default state;
