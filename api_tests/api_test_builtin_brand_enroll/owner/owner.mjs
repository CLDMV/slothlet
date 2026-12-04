/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_enroll/owner/owner.mjs
 *	@Date: 2026-11-30T21:14:51-08:00 (1796102091)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:14:51-08:00 (1796102091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The owner: one set of the fixture's built-in values, its counters, and a way to put them back.
 * @module api_test_builtin_brand_enroll/owner
 */
import { makeValues } from "../lib/values.mjs";

const made = makeValues();

export const re = made.re;
export const date = made.date;
export const str = made.str;
export const map = made.map;

/**
 * The owner's own view of its values: call counts, `lastIndex`, the date's time and the map's entries.
 * @returns {object} The state.
 */
export function state() {
	return made.state();
}

/** Put every value and counter back as built. */
export function reset() {
	made.reset();
}

/**
 * Whether a value is one of the owner's own objects.
 * @param {*} value - The value.
 * @returns {boolean} Whether it is.
 */
export function isOwn(value) {
	return value === re || value === date || value === str || value === map;
}
