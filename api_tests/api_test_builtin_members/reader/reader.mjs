/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_members/reader/reader.mjs
 *	@Date: 2026-11-30T12:09:56-08:00 (1796069396)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T12:55:33-08:00 (1796072133)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const TypedArray = Object.getPrototypeOf(Uint8Array);

/**
 * Swap a built-in member for one that notes what it ran on, run `use`, and put the member back.
 * @param {object} holder - The prototype or constructor holding the member.
 * @param {PropertyKey} key - The member.
 * @param {function(PropertyDescriptor, function(*): void): PropertyDescriptor} swap - Makes the stand-in.
 * @param {function(): *} use - What to run while it stands in.
 * @returns {{answer: *, seen: Array<*>}} What `use` answered and what the stand-in ran on.
 */
function standIn(holder, key, swap, use) {
	const original = Object.getOwnPropertyDescriptor(holder, key);
	const seen = [];
	Object.defineProperty(
		holder,
		key,
		swap(original, (value) => seen.push(value))
	);
	try {
		return { answer: use(), seen };
	} finally {
		Object.defineProperty(holder, key, original);
	}
}

export function writeStore() {
	try {
		self.owner.store.set("a", 2);
		return "written";
	} catch (error) {
		return error.code ?? error.message;
	}
}

export function method() {
	return standIn(
		Map.prototype,
		"get",
		(original, note) => ({
			...original,
			value: function (key) {
				note(this);
				return original.value.call(this, key);
			}
		}),
		() => self.owner.store.get("a")
	);
}

export function getter() {
	return standIn(
		Map.prototype,
		"size",
		(original, note) => ({
			...original,
			get() {
				note(this);
				return original.get.call(this);
			}
		}),
		() => self.owner.store.size
	);
}

export function length() {
	return standIn(
		TypedArray.prototype,
		"length",
		(original, note) => ({
			...original,
			get() {
				note(this);
				return original.get.call(this);
			}
		}),
		() => self.owner.bytes.length
	);
}

export function species() {
	const seen = [];
	class Noting extends Uint8Array {
		constructor(...args) {
			for (const arg of args) seen.push(arg);
			super(...args);
		}
	}
	const original = Object.getOwnPropertyDescriptor(Uint8Array, Symbol.species);
	Object.defineProperty(Uint8Array, Symbol.species, { configurable: true, get: () => Noting });
	let part;
	try {
		part = self.owner.bytes.subarray(1, 3);
	} finally {
		if (original) Object.defineProperty(Uint8Array, Symbol.species, original);
		else delete Uint8Array[Symbol.species];
	}
	let wrote;
	try {
		part[0] = 99;
		wrote = part[0] === 99 ? "written" : "unchanged";
	} catch (error) {
		wrote = error.code ?? error.message;
	}
	return { answer: Array.from(part), seen, wrote };
}

/**
 * Change what a map iterator's `next` or an added `return` does, so each writes into the entry it reaches, and step
 * through the owner's map with them in place.
 * @param {string} key - `"next"` or `"return"`.
 * @returns {string} What the attempt to step answered.
 */
export function iterator(key) {
	const proto = Object.getPrototypeOf(new Map().entries());
	const next = proto.next;
	const original = Object.getOwnPropertyDescriptor(proto, key);
	const reach = function () {
		try {
			const step = next.call(this);
			if (!step.done) step.value[1].n = 9;
		} catch {
			// Not one of the language's iterators: nothing to reach.
		}
		return { value: undefined, done: true };
	};
	Object.defineProperty(proto, key, { value: reach, configurable: true, writable: true });
	try {
		const entries = self.owner.boxes.entries();
		if (key === "next") entries.next();
		else entries.return();
		return "stepped";
	} catch (error) {
		return error.code ?? error.message;
	} finally {
		if (original) Object.defineProperty(proto, key, original);
		else delete proto[key];
	}
}

/**
 * Replace the prototype of the map the owner hands out, a change to the owner's code the reader may not make.
 * @returns {string} What the attempt answered.
 */
export function reshapeHanded() {
	try {
		Object.setPrototypeOf(self.owner.give(), { get: () => "mine" });
		return "written";
	} catch (error) {
		return error.code ?? error.message;
	}
}

/** The members `handed` changes, with what each reads on the value the owner hands out. */
const HANDED = {
	forEach: [Map.prototype, "value", (map) => map.forEach(() => {})],
	get: [Map.prototype, "value", (map) => map.get("a")],
	has: [Map.prototype, "value", (map) => map.has("a")],
	size: [Map.prototype, "get", (map) => map.size],
	cacheGet: [Map.prototype, "value", (map) => map.get("a"), "get"],
	cacheSize: [Map.prototype, "get", (map) => map.size, "size"]
};

/**
 * Change one built-in member so that it notes what it runs on, and use it on a value the owner hands out.
 * @param {string} name - The member, a key of `HANDED`.
 * @returns {{answer: *, seen: Array<*>}} What the read answered and what the changed member ran on.
 */
export function handed(name) {
	const [holder, slot, use, member = name] = HANDED[name];
	const value = member !== name ? self.owner.giveCache() : self.owner.give();
	return standIn(
		holder,
		member,
		(original, note) => ({
			...original,
			[slot]: function (...args) {
				note(this);
				return Reflect.apply(original[slot], this, args);
			}
		}),
		() => use(value)
	);
}
