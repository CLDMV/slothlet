/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_own_object/api/user/user.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads and writes an object it is handed, and a key of the run through `self`.
 * @module api_tests/api_test_run_own_object/api/user
 */
import { self } from "@cldmv/slothlet/runtime";

let held;

/**
 * Keep an object.
 * @param {{a: number}} object - The object.
 * @returns {boolean} True.
 */
export function take(object) {
	held = object;
	return true;
}

/**
 * Write `a` of the object kept.
 * @param {number} value - The value.
 */
export function write(value) {
	held.a = value;
}

/**
 * Read `a` of the object kept.
 * @returns {number} The value.
 */
export function readHeld() {
	return held.a;
}

/**
 * Read an object's `a`.
 * @param {{a: number}} object - The object.
 * @returns {number} The value.
 */
export function read(object) {
	return object.a;
}

/**
 * Write an object's `a`.
 * @param {{a: number}} object - The object.
 * @param {number} value - The value.
 */
export function change(object, value) {
	object.a = value;
}

/**
 * Write `a` of the object at the root key `h`.
 * @param {number} value - The value.
 */
export function atRoot(value) {
	self.h.a = value;
}

/**
 * Write `a` of the object at the key `h` of the `data` node.
 * @param {number} value - The value.
 */
export function belowNode(value) {
	self.data.h.a = value;
}
