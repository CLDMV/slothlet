/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_front_values/api/writer.mjs
 *	@Date: 2026-12-01T15:03:49-08:00 (1796166229)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T15:23:45-08:00 (1796167425)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that writes and reads the `data` file's values through `self`, or a value it is handed.
 * @module api_tests/api_test_run_host_front_values/api/writer
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Add a key to the `Map` at `data.<name>` through `self`.
 * @param {string} name - The member of `data`.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function write(name, key) {
	self.data[name].set(key, 1);
	return true;
}

/**
 * Add a key to the `Map` the `data` file's `outer` holds at `"inner"`, through `self`.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function writeInner(key) {
	self.data.outer.get("inner").set(key, 1);
	return true;
}

/**
 * The keys of the `Map` at `data.<name>` as `self` reads it.
 * @param {string} [name="map"] - The member of `data`.
 * @returns {Array<*>} The keys.
 */
export function keys(name = "map") {
	return [...self.data[name].keys()];
}

/**
 * Add a key to a `Map` the caller hands over.
 * @param {Map} map - The map.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function put(map, key) {
	map.set(key, 1);
	return true;
}

let kept = null;

/**
 * Keep a value the caller hands over, for {@link useKept}.
 * @param {*} value - The value.
 * @returns {boolean} True.
 */
export function keep(value) {
	kept = value;
	return true;
}

/**
 * Add a key to the `Map` {@link keep} kept, and read its keys.
 * @param {string} key - The key.
 * @returns {Array<*>} The keys.
 */
export function useKept(key) {
	kept.set(key, 1);
	return [...kept.keys()];
}

/**
 * Write a new `Map` holding `key` at `data.fresh` through `self`.
 * @param {string} key - The key.
 * @returns {boolean} True.
 */
export function writeFresh(key) {
	self.data.fresh = new Map([[key, 1]]);
	return true;
}
