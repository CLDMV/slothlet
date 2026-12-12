/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_member_definitions/api/ops.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that defines, assigns to and describes members of the `data` values and the `ns` folder
 * through `self`, or through a node it kept from before the run.
 * @module api_tests/api_test_run_member_definitions/api/ops
 */

import { self } from "@cldmv/slothlet/runtime";

const SYM = Symbol.for("run-member-definitions.sym");

/** What the module kept of `self`, before the run: `data.*` nodes and the `ns` folder. */
const kept = {};

/**
 * A key as a step names it.
 * @param {string} key - The name.
 * @returns {string|symbol} The key.
 */
const keyOf = (key) => (key === "sym" ? SYM : key);

/**
 * The value a step works on.
 * @param {"self"|"kept"} where - Through `self` now, or through the node kept before the run.
 * @param {string} name - `"obj"`, `"inst"`, `"fn"`, `"list"`, `"ns"` or `"root"`.
 * @returns {object|Function} The value.
 */
function at(where, name) {
	if (where === "kept") return kept[name];
	if (name === "root") return self;
	if (name === "ns") return self.ns;
	return self.data[name];
}

/**
 * A value as the suite compares it.
 * @param {*} value - The value.
 * @returns {*} What to compare.
 */
function snap(value) {
	if (typeof value === "function") return "function";
	if (typeof value === "symbol") return String(value);
	if (typeof value === "object" && value !== null) return JSON.stringify(value);
	return value;
}

/**
 * What a step answers: its result, or the name of what it threw.
 * @param {function(): *} step - The step.
 * @returns {object} The answer.
 */
function attempt(step) {
	try {
		return { ok: snap(step()) ?? null };
	} catch (error) {
		return { threw: error.constructor.name };
	}
}

/**
 * Keep the nodes the module reads through `self` now, to write through them later.
 * @returns {boolean} True.
 */
export function keep() {
	for (const name of ["obj", "inst", "fn", "list"]) kept[name] = self.data[name];
	kept.ns = self.ns;
	return true;
}

/**
 * `Object.defineProperty` on a value.
 * @param {"self"|"kept"} where - The route.
 * @param {string} name - The value.
 * @param {string} key - The member.
 * @param {object} descriptor - The descriptor.
 * @returns {object} The answer.
 */
export function define(where, name, key, descriptor) {
	return attempt(() => {
		Object.defineProperty(at(where, name), keyOf(key), descriptor);
		return true;
	});
}

/**
 * An assignment, in strict code.
 * @param {"self"|"kept"} where - The route.
 * @param {string} name - The value.
 * @param {string} key - The member.
 * @param {*} value - The value assigned.
 * @returns {object} The answer.
 */
export function assign(where, name, key, value) {
	return attempt(() => {
		at(where, name)[keyOf(key)] = value;
		return true;
	});
}

/**
 * `Reflect.set` on a value.
 * @param {"self"|"kept"} where - The route.
 * @param {string} name - The value.
 * @param {string} key - The member.
 * @param {*} value - The value set.
 * @returns {object} The answer.
 */
export function reflectSet(where, name, key, value) {
	return attempt(() => Reflect.set(at(where, name), keyOf(key), value));
}

/**
 * What a member of a value looks like: its descriptor's kind and attributes, what it reads, and whether it is listed.
 * @param {"self"|"kept"} where - The route.
 * @param {string} name - The value.
 * @param {string} key - The member.
 * @returns {object} The reads.
 */
export function look(where, name, key) {
	const target = at(where, name);
	const member = keyOf(key);
	return {
		desc: attempt(() => {
			const held = Reflect.getOwnPropertyDescriptor(target, member);
			if (held === undefined) return null;
			return "value" in held
				? { kind: "data", writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }
				: { kind: "accessor", get: typeof held.get, set: typeof held.set, enumerable: held.enumerable, configurable: held.configurable };
		}),
		read: attempt(() => Reflect.get(target, member)),
		held: attempt(() => {
			const held = Reflect.getOwnPropertyDescriptor(target, member);
			return held !== undefined && "value" in held ? held.value : null;
		}),
		listed: attempt(() => (typeof member === "string" ? Object.keys(target).includes(member) : null))
	};
}

/**
 * An assignment to a member of a member (`value[key][subkey] = x`), in strict code.
 * @param {"self"|"kept"} where - The route.
 * @param {string} name - The value.
 * @param {string} key - The member that holds an object.
 * @param {string} subkey - The member of that object.
 * @param {*} value - The value assigned.
 * @returns {object} The answer.
 */
export function assignIn(where, name, key, subkey, value) {
	return attempt(() => {
		at(where, name)[keyOf(key)][subkey] = value;
		return true;
	});
}

/**
 * A member of a member (`value[key][subkey]`).
 * @param {"self"|"kept"} where - The route.
 * @param {string} name - The value.
 * @param {string} key - The member that holds an object.
 * @param {string} subkey - The member of that object.
 * @returns {object} The answer.
 */
export function readIn(where, name, key, subkey) {
	return attempt(() => at(where, name)[keyOf(key)][subkey]);
}
