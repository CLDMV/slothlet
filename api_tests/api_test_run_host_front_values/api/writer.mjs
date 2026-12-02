/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_front_values/api/writer.mjs
 *	@Date: 2026-12-01T15:03:49-08:00 (1796166229)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:54:48-08:00 (1796201688)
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

/**
 * Close the plain object the `data` file's `holder` holds at `"o"`, as this file's own view of it reads it: the run's
 * view of the object, as `self` hands it to this file in a run. Answers what the closing answered, or the error's
 * constructor name when it threw.
 * @param {string} how - The closing: `"preventExtensions"`, `"seal"` or `"freeze"`.
 * @returns {string} What it answered.
 */
export function closeRawView(how) {
	const object = self.data.holder.get("o");
	try {
		Object[how](object);
		return "ok";
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What this file's view of the object the `data` file's `holder` holds at `"o"` reads: its own keys, whether it is
 * frozen, sealed or extensible, the descriptor of `x`, and whether `x` reads. A read that throws answers the error's
 * constructor name, so a Proxy-invariant `TypeError` is seen rather than swallowed.
 * @returns {object} The reads.
 */
export function rawViewState() {
	const object = self.data.holder.get("o");
	const attempt = (read) => {
		try {
			return read();
		} catch (error) {
			return "THREW " + error.constructor.name;
		}
	};
	return {
		keys: attempt(() => Reflect.ownKeys(object).map(String)),
		isFrozen: attempt(() => Object.isFrozen(object)),
		isSealed: attempt(() => Object.isSealed(object)),
		isExtensible: attempt(() => Object.isExtensible(object)),
		descriptor: attempt(() => Object.getOwnPropertyDescriptor(object, "x")?.configurable),
		read: attempt(() => object.x)
	};
}
