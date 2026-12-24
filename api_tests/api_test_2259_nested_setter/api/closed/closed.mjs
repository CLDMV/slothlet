/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2259_nested_setter/api/closed/closed.mjs
 *	@Date: 2026-12-23T21:15:07-08:00 (1798089307)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T21:15:07-08:00 (1798089307)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting objects with a hidden or symbol accessor, which a call into its file deletes before it
 * closes the object.
 */
import { self } from "@cldmv/slothlet/runtime";
import { closeDown, closedState, keyOf, makeClosed } from "../../lib/closed.mjs";

const values = makeClosed();

export const hid = values.hid;
export const hidGet = values.hidGet;
export const sym = values.sym;
export const symGet = values.symGet;

/**
 * The call into the file that deletes the accessors and closes the objects.
 * @returns {void}
 */
export function tear() {
	closeDown(values);
}

/**
 * What the module's own values hold now.
 * @returns {object} Their state.
 */
export function raw() {
	return closedState(values);
}

/**
 * A module write through its own `self`.
 * @param {string} name - The member.
 * @param {number} value - The value.
 * @returns {void}
 */
export function write(name, value) {
	self.closed[name][keyOf(name)] = value;
}

/**
 * A module write to the member two other files export.
 * @param {number} value - The value.
 * @returns {void}
 */
export function writeShared(value) {
	self.both.m.me = value;
}
