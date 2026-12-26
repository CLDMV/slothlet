/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_tree_copy_members/api/data/data.mjs
 *	@Date: 2026-12-10T21:35:54-08:00 (1796967354)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:05:00-08:00 (1797041100)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #1269: members a module added under a `Symbol.for` key, an object the module keeps
 * privately and returns from a call, the members' reads, a member the module creates at the root, and calls that hand
 * back what they were given.
 */

import { self } from "@cldmv/slothlet/runtime";

/** The key the module's member is under. */
export const MEMBER_KEY = Symbol.for("slothlet.test.1269");

/** The object the module keeps privately and returns from `getPriv`. */
const priv = { n: 1 };

/** The object the module exports and holds a `Symbol.for` member of itself. */
export const plain = { x: 7 };

// The module adds a member under the `Symbol.for` key to the object it exports, as its code runs.
plain[MEMBER_KEY] = "plain-symbol";

/**
 * Adds members through `self`: one under the `Symbol.for` key, one under a string key, as module code does.
 * @param {string} [value] - What the symbol member holds.
 * @returns {Array<*>} What each write read back right after it was made.
 */
export function addSymbolMember(value = "module-symbol") {
	self[MEMBER_KEY] = value;
	self.marked = "module-string";
	self.data[MEMBER_KEY] = `${value}-on-data`;
	return [self[MEMBER_KEY], self.data[MEMBER_KEY]];
}

/**
 * Reads the member the module added under the `Symbol.for` key, through the node.
 * @returns {*} What the member holds.
 */
export function readSymbolMember() {
	return self[MEMBER_KEY];
}

/**
 * The object the module keeps privately.
 * @returns {object} The private object.
 */
export function getPriv() {
	return priv;
}

/**
 * Creates a member at the root through `self`, holding an object, and a `Symbol.for` member of that object.
 * @returns {boolean} True.
 */
export function makeOwned() {
	self.made = { x: 1 };
	self.made[MEMBER_KEY] = "made-symbol";
	return true;
}

/**
 * Writes the member the module created at the root.
 * @param {*} value - What to write.
 * @returns {*} What the member reads back.
 */
export function writeMade(value) {
	self.made.x = value;
	return self.made.x;
}

/**
 * Hands back what it was given.
 * @param {*} value - Anything.
 * @returns {*} The same value.
 */
export function echo(value) {
	return value;
}

/**
 * Hands back an object holding what it was given.
 * @param {*} value - Anything.
 * @returns {{x: *}} An object holding it.
 */
export function box(value) {
	return { x: value };
}
