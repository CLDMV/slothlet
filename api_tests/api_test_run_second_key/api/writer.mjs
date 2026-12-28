/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_second_key/api/writer.mjs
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
 * @fileoverview A module that changes and reads what the run holds under a key, through `self`, as the rules allow it.
 * @module api_tests/api_test_run_second_key/api/writer
 */
import { self } from "@cldmv/slothlet/runtime";

const at = (key) => key.split(".").reduce((object, name) => object[name], self);
let held;

/**
 * Set `n`.
 * @param {string} key - The key, dot separated.
 */
export function write(key) {
	at(key).n = 5;
}

/**
 * Define `n`.
 * @param {string} key - The key.
 */
export function define(key) {
	Object.defineProperty(at(key), "n", { value: 5, writable: true, enumerable: true, configurable: true });
}

/**
 * Delete `n`.
 * @param {string} key - The key.
 */
export function remove(key) {
	delete at(key).n;
}

/**
 * Close the object.
 * @param {string} key - The key.
 */
export function close(key) {
	Object.preventExtensions(at(key));
}

/**
 * Give the object a prototype.
 * @param {string} key - The key.
 */
export function proto(key) {
	Object.setPrototypeOf(at(key), { given: 1 });
}

/**
 * Set `n` of the object below.
 * @param {string} key - The key.
 */
export function inner(key) {
	at(key).inner.n = 5;
}

/**
 * Push on the array.
 * @param {string} key - The key.
 */
export function push(key) {
	at(key).push(2);
}

/**
 * Read `n`.
 * @param {string} key - The key.
 * @returns {number} The value.
 */
export function read(key) {
	return at(key).n;
}

/**
 * Keep what the key holds.
 * @param {string} key - The key.
 */
export function hold(key) {
	held = at(key);
}

/**
 * Set `n` of the object kept.
 */
export function writeHeld() {
	held.n = 5;
}
