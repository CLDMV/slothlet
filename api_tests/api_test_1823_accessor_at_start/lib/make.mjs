/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/lib/make.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T21:40:13-08:00 (1798436413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Objects with an accessor `me` over a variable of their own, the changes a file makes to them, and the
 * registry the other files reach them by.
 */

/** The objects the loaded files have made, by name. */
export const objects = Object.create(null);

/**
 * An object whose accessor `me` reads the name and the value its setter stored.
 * @param {string} name - The name the object is registered under, and the getter's prefix.
 * @returns {object} The object.
 */
export function make(name) {
	let held = 1;
	const obj = {
		get me() {
			return name + held;
		},
		set me(value) {
			held = value;
		}
	};
	objects[name] = obj;
	return obj;
}

/**
 * An object whose `me` has a getter and no setter.
 * @param {string} name - The name the object is registered under.
 * @returns {object} The object.
 */
export function makeGetter(name) {
	const obj = {
		get me() {
			return name;
		}
	};
	objects[name] = obj;
	return obj;
}

/**
 * Change a member: delete it, replace it with an accessor over another variable, make it data, or make it read-only.
 * @param {string} name - The registered object.
 * @param {"drop"|"replace"|"data"|"lock"} kind - The change.
 * @param {string} [key="me"] - The member.
 * @returns {void}
 */
export function change(name, kind, key = "me") {
	const obj = objects[name];
	if (kind === "drop") {
		delete obj[key];
	} else if (kind === "replace") {
		let held = 1;
		Object.defineProperty(obj, key, {
			get: () => "new" + held,
			set: (value) => {
				held = value;
			},
			enumerable: true,
			configurable: true
		});
	} else {
		Object.defineProperty(obj, key, { value: 7, writable: kind === "data", enumerable: true, configurable: true });
	}
}
