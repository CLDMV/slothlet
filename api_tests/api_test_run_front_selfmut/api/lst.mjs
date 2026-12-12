/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_selfmut/api/lst.mjs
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
 * @fileoverview An ESM file whose export is the module's own array, whose element the file replaces (#981): the front
 * stands for what the array holds at the index now.
 * @module api_tests/api_test_run_front_selfmut/api/lst
 */

/** The module's own array. */
export const list = [new Map([["l0", 1]])];

/**
 * Replace the `Map` the array holds at index 0, on a timer.
 * @returns {boolean} True.
 */
export function later() {
	setTimeout(() => {
		list[0] = new Map([["l1", 1]]);
	}, 2);
	return true;
}
