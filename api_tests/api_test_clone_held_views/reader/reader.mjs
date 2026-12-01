/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_clone_held_views/reader/reader.mjs
 *	@Date: 2026-11-30T06:10:50-08:00 (1796047850)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T06:21:32-08:00 (1796048492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reads the owner's members through `self`, keeps one, and clones what it reads.
 * @module api_test_clone_held_views.reader
 */
import { self } from "@cldmv/slothlet/runtime";
import { types } from "node:util";

let held = null;

/**
 * What cloning a value gives: its copy, or the name of the error thrown.
 * @param {*} value - The value.
 * @returns {{copy: *}|{error: string}} The outcome.
 */
function outcome(value) {
	try {
		return { copy: structuredClone(value) };
	} catch (error) {
		return { error: error.name };
	}
}

/**
 * Keep the owner's date as this module reads it.
 * @returns {void}
 */
export function hold() {
	held = self.owner.when;
}

/**
 * Whether what {@link hold} kept is a view rather than the date itself.
 * @returns {boolean} True for a view.
 */
export function heldIsView() {
	return types.isProxy(held);
}

/**
 * Clone the date kept by {@link hold}, as a time.
 * @returns {{time: number}|{error: string}} The clone's time, or the error.
 */
export function cloneHeld() {
	const result = outcome(held);
	return "copy" in result ? { time: result.copy.getTime() } : result;
}

/**
 * Clone the owner's function as this module reads it.
 * @returns {{copy: *}|{error: string}} The outcome.
 */
export function cloneAct() {
	return outcome(self.owner.act);
}

/**
 * Clone a function the owner made and handed back to this module.
 * @returns {{copy: *}|{error: string}} The outcome.
 */
export function cloneMade() {
	return outcome(self.owner.make());
}
