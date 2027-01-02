/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/object-describe.mjs
 *	@Date: 2026-12-29T13:44:01-08:00 (1798580641)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:08-08:00 (1798825388)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared object-introspection helpers the suites re-declared per file.
 * @module tests/vitests/setup/object-describe
 */

/**
 * The names on a value beyond its own keys.
 * @param {object} value - The value to inspect.
 * @returns {string[]} The inherited names.
 */
export function inheritedNames(value) {
	const own = Object.keys(value);
	const names = [];
	for (const name in value) if (!own.includes(name)) names.push(name);
	return names;
}

/**
 * A property descriptor with its value replaced by a type label, for comparisons that must not hold the value.
 * @param {object} object - The holder.
 * @param {string} key - The property.
 * @returns {object|undefined} The described descriptor, or undefined when absent.
 */
export const described = (object, key) => {
	const descriptor = Object.getOwnPropertyDescriptor(object, key);
	if (!descriptor) return descriptor;
	if ("value" in descriptor && descriptor.value !== null && typeof descriptor.value === "object") delete descriptor.value;
	for (const half of ["get", "set"]) if (half in descriptor) descriptor[half] = typeof descriptor[half];
	return descriptor;
};

/**
 * A member's descriptor reduced to what comparisons hold: kinds instead of values.
 * @param {object} target - The holder.
 * @param {string} key - The property.
 * @returns {object|null} The described member, or null when absent.
 */
export const describeMember = (target, key) => {
	const held = Object.getOwnPropertyDescriptor(target, key);
	if (held === undefined) return null;
	const out = { enumerable: held.enumerable, configurable: held.configurable };
	if ("value" in held) {
		out.writable = held.writable;
		out.value = typeof held.value === "object" || typeof held.value === "function" ? typeof held.value : held.value;
	} else {
		out.get = typeof held.get;
		out.set = typeof held.set;
	}
	return out;
};

/**
 * A value's shape: own keys, per-key descriptor flags and the freeze/seal/extensible state.
 * @param {object} o - The value.
 * @returns {object} The shape.
 */
export const shape = (o) => ({
	keys: Reflect.ownKeys(o).map(String),
	descriptors: Object.fromEntries(
		Reflect.ownKeys(o).map((key) => {
			const held = Object.getOwnPropertyDescriptor(o, key);
			return [String(key), { writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }];
		})
	),
	frozen: Object.isFrozen(o),
	sealed: Object.isSealed(o),
	extensible: Object.isExtensible(o)
});

/**
 * Delete a value's prototype in strict mode, answering the refusal's type name on failure.
 * @param {object} o - The value.
 * @returns {string|boolean} False-ish result or the error's constructor name.
 */
export const strictDelete = (o) => {
	"use strict";
	try {
		return delete o.prototype;
	} catch (error) {
		return error.constructor.name;
	}
};

/**
 * Classify a value for comparison: its kind and a stable string form, never throwing.
 * @param {unknown} value - The value.
 * @returns {string} The classification.
 */
export function classify(value) {
	if (value === undefined) return "undefined";
	if (typeof value === "function") {
		try {
			return `fn:${JSON.stringify(value())}`;
		} catch (error) {
			return `fn-throws:${error?.constructor?.name ?? String(error)}`;
		}
	}
	if (value !== null && typeof value === "object") {
		try {
			return `obj:${JSON.stringify(value.mark ?? "unmarked")}`;
		} catch {
			return "obj-unreadable";
		}
	}
	return JSON.stringify(value);
}

/**
 * A function whose toString answers a custom string, for suites asserting on function identity surfaces.
 * @returns {Function} The twin.
 */
export function functionTwin() {
	const twin = function root() {
		return "root";
	};
	Object.defineProperty(twin, "toString", {
		value: function toString() {
			return "custom";
		},
		writable: true,
		enumerable: false,
		configurable: true
	});
	return twin;
}
