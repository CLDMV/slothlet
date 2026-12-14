/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_member_definitions/lib/shapes.mjs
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
 * @fileoverview The values the `data` file exports, made fresh, and the reads and steps the suite makes of them, so a
 * test can make the same steps on plain values and compare.
 * @module api_tests/api_test_run_member_definitions/lib/shapes
 */

/**
 * A symbol-keyed member's key.
 * @type {symbol}
 */
export const SYM = Symbol.for("run-member-definitions.sym");

/**
 * The members of `data` the suite works on: an object, a class instance, a function and an array.
 * @type {Array<string>}
 */
export const NAMES = ["obj", "inst", "fn", "list"];

/**
 * Every member name the suite's steps may leave on a value; a dump reads these and no others.
 * @type {Array<string>}
 */
export const DUMP_KEYS = [
	"x",
	"ax",
	"inner",
	"sym",
	"0",
	"1",
	"2",
	"5",
	"length",
	"l",
	"r",
	"q",
	"last",
	"m",
	"g",
	"t",
	"th",
	"a",
	"w",
	"e",
	"n"
];

/**
 * A class whose instances the suite uses.
 */
class Box {
	/**
	 * Make one.
	 */
	constructor() {
		this.x = 7;
	}
}

/**
 * Give a value the members every shape carries: `x`, an own accessor `ax` over it, a nested `inner` object and a
 * symbol-keyed member.
 * @param {object|Function} target - The value.
 * @returns {object|Function} The same value.
 */
function carry(target) {
	target.x = 7;
	Object.defineProperty(target, "ax", {
		get() {
			return this.x;
		},
		set(value) {
			this.x = value;
		},
		enumerable: true,
		configurable: true
	});
	target.inner = { y: 1 };
	target[SYM] = 1;
	return target;
}

/**
 * Fresh values: an object, a class instance, a function and an array, each with `x`, `ax`, `inner` and a symbol member.
 * @returns {{obj: object, inst: object, fn: Function, list: Array<number>}} The values.
 */
export function makeShapes() {
	const fn = function fn() {
		return 1;
	};
	return { obj: carry({}), inst: carry(new Box()), fn: carry(fn), list: carry([1, 2, 3]) };
}

/**
 * Fresh values for the `ns` folder: one function, `a`.
 * @returns {{a: Function}} The values.
 */
export function makeNs() {
	return {
		a() {
			return 1;
		}
	};
}

/**
 * The key a step names: `"sym"` is the symbol member's.
 * @param {string} key - The name.
 * @returns {string|symbol} The key.
 */
export const resolveKey = (key) => (key === "sym" ? SYM : key);

/**
 * A value read member by member: what a read of each own enumerable member answers, as a plain value. A run's view of a node reads
 * what the run wrote this way (its serialization through `toJSON` does not, #1367).
 * @param {*} value - The value.
 * @param {number} [depth] - How far below the first value it is.
 * @returns {*} The plain copy.
 */
function readCopy(value, depth = 0) {
	if (typeof value === "function") return "function";
	if (value === null || typeof value !== "object" || depth > 3) return value;
	const out = Array.isArray(value) ? [] : {};
	for (const key of Object.keys(value)) out[key] = readCopy(value[key], depth + 1);
	return out;
}

/**
 * A value as the suite compares it: a primitive as it is, an object by what its members read, a function by its type.
 * @param {*} value - The value.
 * @returns {*} What to compare.
 */
export function snap(value) {
	if (typeof value === "function") return "function";
	if (typeof value === "symbol") return String(value);
	if (typeof value === "object" && value !== null) return JSON.stringify(readCopy(value));
	return value;
}

/**
 * What a step answers: its result, or the name of what it threw.
 * @param {function(): *} step - The step.
 * @returns {*} The answer.
 */
export function attempt(step) {
	try {
		return { ok: snap(step()) ?? null };
	} catch (error) {
		return { threw: error.constructor.name };
	}
}

/**
 * A member as the language reports it: its descriptor's kind and attributes, the value it reads, and whether it is
 * listed by `Object.keys`.
 * @param {object|Function} target - The value.
 * @param {string} key - The member's name (`"sym"` for the symbol member).
 * @returns {object} The reads.
 */
export function look(target, key) {
	const name = resolveKey(key);
	return {
		desc: attempt(() => {
			const held = Reflect.getOwnPropertyDescriptor(target, name);
			if (held === undefined) return null;
			return "value" in held
				? { kind: "data", writable: held.writable, enumerable: held.enumerable, configurable: held.configurable }
				: { kind: "accessor", get: typeof held.get, set: typeof held.set, enumerable: held.enumerable, configurable: held.configurable };
		}),
		read: attempt(() => Reflect.get(target, name)),
		held: attempt(() => {
			const held = Reflect.getOwnPropertyDescriptor(target, name);
			return held !== undefined && "value" in held ? held.value : null;
		}),
		listed: attempt(() => (typeof name === "string" ? Object.keys(target).includes(name) : null))
	};
}

/**
 * Every member the suite's steps may leave on a value, read as `look` reads one.
 * @param {object|Function} target - The value.
 * @returns {object} The reads, by member name.
 */
export function dump(target) {
	const out = {};
	for (const key of DUMP_KEYS) out[key] = look(target, key);
	return out;
}

/**
 * An accessor descriptor over `x` whose setter logs what it was called with.
 * @param {Array<*>} log - Where the setter writes: `[this.x before, the value]`.
 * @param {object} [extra] - Attributes of the descriptor.
 * @returns {object} The descriptor.
 */
export function accessorDesc(log, extra = {}) {
	return {
		get() {
			return this.x;
		},
		set(value) {
			log.push([this.x, value]);
			this.x = value;
		},
		enumerable: true,
		configurable: true,
		...extra
	};
}

/**
 * A descriptor as JSON-safe data, so a step's result can carry it.
 * @param {*} value - Any value.
 * @returns {*} The value after a JSON round trip, `null` for `undefined`.
 */
export const norm = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
