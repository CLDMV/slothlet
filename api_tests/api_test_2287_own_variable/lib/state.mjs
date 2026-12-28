/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable/lib/state.mjs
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
 * @fileoverview The state the fixture's files and the test share: the gate a call waits at, the signal a timer sends,
 * and the object a helper changes for the file that owns it. Kept on `globalThis` so the file the test imports and the
 * one the loader runs are the same record.
 * @module api_tests/api_test_2287_own_variable/lib/state
 */

export const G = (globalThis[Symbol.for("slothlet.test.2287")] ??= {});

/**
 * Swap an object member of the given object, as a helper a file calls does.
 * @param {object} object - The object whose `rep` is replaced.
 * @returns {void}
 */
export function swapRep(object) {
	object.rep = { a: 9 };
}

/**
 * Replace `rep` of the object the data file registered, from a file that does not own it.
 * @returns {void}
 */
export function swapShared() {
	G.acc.rep = { a: 9 };
}

/**
 * Change a member inside `rep` of the object the data file registered, from a file that does not own it.
 * @returns {void}
 */
export function changeShared() {
	G.acc.rep.a = 7;
}
