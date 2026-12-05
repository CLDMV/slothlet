/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_selfmut/api/esm2.mjs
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
 * @fileoverview An ESM file whose exported object's members are replaced with values the segment check must read as
 * they are: a null member, a member set back from null, and an inner object set to null (#981).
 * @module api_tests/api_test_run_front_selfmut/api/esm2
 */

/** The object the file's functions mutate through the module's own variable. */
export const state = { m: new Map([["orig", 1]]), inner: { m: new Map([["in", 1]]) } };

/**
 * Run `fn` on a timer, so nothing on the api announces the change it makes.
 * @param {function(): void} fn - What runs.
 * @returns {boolean} True.
 */
const later = (fn) => {
	setTimeout(fn, 2);
	return true;
};

/**
 * Set the `Map` `state` holds to null.
 * @returns {boolean} True.
 */
export function laterNull() {
	return later(() => {
		state.m = null;
	});
}

/**
 * Set the `Map` `state` holds back from null to one of its own.
 * @returns {boolean} True.
 */
export function laterBack() {
	return later(() => {
		state.m = new Map([["back", 1]]);
	});
}

/**
 * Set the inner object `state` holds to null.
 * @returns {boolean} True.
 */
export function laterInnerNull() {
	return later(() => {
		state.inner = null;
	});
}
