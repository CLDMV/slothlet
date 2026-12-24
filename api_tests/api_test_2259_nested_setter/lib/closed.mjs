/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2259_nested_setter/lib/closed.mjs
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
 * @fileoverview Objects whose accessor is hidden (not enumerable) or under a symbol key, made fresh on each call, and the
 * change that deletes the accessor and then closes the object: the twin the tests take their expected answers from.
 */

/** The symbol key the symbol accessors are held under. */
export const KEY = Symbol.for("slothlet.2259");

/** The names of the objects. */
export const CLOSED = ["hid", "hidGet", "sym", "symGet"];

/**
 * The key an object's accessor is held under.
 * @param {string} name - The object's name.
 * @returns {string|symbol} The key.
 */
export function keyOf(name) {
	return name.startsWith("sym") ? KEY : "p";
}

/**
 * Make a fresh set of the objects: each holds `store: 1` and a hidden or symbol accessor over it, two of them with a
 * getter only.
 * @returns {object} The values.
 */
export function makeClosed() {
	const values = {};
	for (const name of CLOSED) {
		const object = (values[name] = { store: 1 });
		const accessor = { get: () => object.store, enumerable: name.startsWith("sym"), configurable: true };
		if (!name.endsWith("Get")) {
			accessor.set = (value) => {
				object.store = value;
			};
		}
		Object.defineProperty(object, keyOf(name), accessor);
	}
	return values;
}

/**
 * Delete each accessor and then close its object.
 * @param {object} values - The values.
 * @returns {void}
 */
export function closeDown(values) {
	for (const [name, object] of Object.entries(values)) {
		delete object[keyOf(name)];
		Object.preventExtensions(object);
	}
}

/**
 * What the values hold: each object's store, and whether it still holds its accessor key.
 * @param {object} values - The values.
 * @returns {object} The state, by name.
 */
export function closedState(values) {
	const state = {};
	for (const [name, object] of Object.entries(values)) state[name] = [object.store, Object.hasOwn(object, keyOf(name))];
	return state;
}
