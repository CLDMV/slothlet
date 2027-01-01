/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2458_timer_during_load/api/deep.mjs
 *	@Date: 2026-12-30T16:38:05-08:00 (1798677485)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:14:55-08:00 (1798679695)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The node the deny names: `hidden` the rule refuses `timer` to call, and deep members for the strict-equality row.
 */

/** What a refused call would have run. @returns {string} The marker. */
export function hidden() {
	globalThis.__I2458_HIDDEN_RAN = true;
	return "ran";
}

/**
 * A twin of the deep object the timer compares against.
 * @param {number} depth - How deep.
 * @returns {*} The twin.
 */
const twin = (depth) => (depth <= 0 ? "leaf" : { next: twin(depth - 1) });

/**
 * The deep object the timer reads through `self`, as deep as the ask.
 * @param {number} depth - How deep.
 * @returns {*} The deep object.
 */
export const d = (depth) => twin(depth);

/** A deep member: what a read of its own walks level by level. @type {*} */
export const d300 = twin(300);

/** A deep member at the boundary the issue names. @type {*} */
export const d336 = twin(336);

/** A deep member one past the boundary the issue names. @type {*} */
export const d337 = twin(337);
