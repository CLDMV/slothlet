/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/owner/owner.mjs
 *	@Date: 2026-12-21T15:56:48-08:00 (1797897408)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:24:05-08:00 (1797956645)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Data that holds itself, directly or through another object or an array: through the module's own
 * `toJSON`, as an exported class instance, as an own `toJSON` giving the same self-holding instance on each call, and
 * as plain exported objects, beside a plain object held twice with no cycle at all, a class instance with `#private`
 * state given by a `toJSON`, a flat result, and a result holding a `Map` that holds the result.
 * @module api_test_serialize_cycle/owner
 */

import { self } from "@cldmv/slothlet/runtime";

/** A class whose instances hold themselves, with no `toJSON` of their own. */
class SelfHolding {
	/** A member every reader may read. */
	pub = 1;
	/** A member the rules may leave out. */
	hidden = "H";
	/** The instance itself. */
	me = this;
}

/** A class whose instances hold themselves and answer a member through a `#private` field. */
class PrivateSelf {
	/** A `#private` field only the class's own code reads. */
	#s = "S";
	/** A member every reader may read. */
	pub = 1;
	/** The instance itself. */
	me = this;
	/** The `#private` field's length, read through the prototype's getter. */
	get n() {
		return this.#s.length;
	}
}

/** A class whose `toJSON` gives the same self-holding instance on each call. */
class SharedCycle {
	/**
	 * The instance the class holds, given as the serialized form on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return privateSelf;
	}
}

const privateSelf = new PrivateSelf();

/** A class whose instances serialize through a `toJSON` giving data that holds itself. */
class SelfCycle {
	/**
	 * Data holding itself, freshly made on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H" };
		out.me = out;
		return out;
	}
}

/** A class whose instances serialize through a `toJSON` giving data an array of its own holds. */
class ArrayCycle {
	/**
	 * Data an array of its own holds, freshly made on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H", list: [] };
		out.list.push(out);
		return out;
	}
}

/** A class whose instances serialize through a `toJSON` giving two objects that cycle through each other. */
class RingCycle {
	/**
	 * Two objects holding each other, freshly made on each call.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const first = { pub: 1, hidden: "A" };
		const second = { pub: 2, hidden: "B" };
		first.peer = second;
		second.up = first;
		return { first, second };
	}
}

const boxed = { pub: 1, hidden: "H" };
boxed.list = [boxed];

const shared = { pub: 1, hidden: "H" };

export const cfg = Object.assign(new SelfCycle(), { name: "cfg" });
export const inst = new SelfHolding();
export const cached = Object.assign(new SharedCycle(), { name: "cached" });
export const cycled = Object.assign(new ArrayCycle(), { name: "cycled" });
export const ring = Object.assign(new RingCycle(), { name: "ring" });
export const boxedValue = boxed;
export const sharedValue = shared;
export const holder = { a: shared, b: shared };

/** A class whose instances hold `#private` state a getter and a method read. */
class Box {
	/** A `#private` field only the class's own code reads. */
	#s = "S";
	/** A member every reader may read. */
	pub = 1;
	/** A member the rules may leave out. */
	hidden = "H";
	/** The `#private` field's length, read through the prototype's getter. */
	get n() {
		return this.#s.length;
	}
	/**
	 * Grows the `#private` field.
	 * @returns {number} The field's new length.
	 */
	bump() {
		this.#s += "S";
		return this.#s.length;
	}
}

/** A class whose `toJSON` gives one `Box`, the same on each call. */
class BoxResult {
	/**
	 * The box the class holds.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return box;
	}
}

/** A class whose `toJSON` gives a flat object, freshly made on each call. */
class FlatResult {
	/**
	 * A flat object with a member the rules may leave out.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return { a: 1, hidden: "H" };
	}
}

/** A class whose `toJSON` gives an object holding a `Map` that holds the object, freshly made on each call. */
class MapResult {
	/**
	 * An object whose `Map` holds the object itself.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H" };
		out.m = new Map([
			["k", out],
			["hidden", "MH"],
			["pub", "MP"]
		]);
		return out;
	}
}

const box = new Box();

export const boxResult = Object.assign(new BoxResult(), { name: "boxResult" });
export const flat = Object.assign(new FlatResult(), { name: "flat" });
export const mapped = Object.assign(new MapResult(), { name: "mapped" });

/** A class whose `toJSON` gives members that two modules' rules each leave out some of, freshly made on each call. */
class SplitResult {
	/**
	 * Data with a member each of two readers may not read, and an object member holding a member the second may not read.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return { a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } };
	}
}

/** A class whose `toJSON` gives an object holding a function of its own. */
class FunctionResult {
	/**
	 * Data with a function member.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		return {
			pub: 1,
			fn() {
				return "ran";
			}
		};
	}
}

export const split = Object.assign(new SplitResult(), { name: "split" });
export const fnResult = Object.assign(new FunctionResult(), { name: "fnResult" });

/** A plain object whose own `toJSON` gives an object holding a `Map` that holds it, freshly made on each call. */
export const ownMapped = {
	/**
	 * An object whose `Map` holds the object itself and entries of primitives.
	 * @returns {object} The serialized form.
	 */
	toJSON() {
		const out = { pub: 1, hidden: "H" };
		out.m = new Map([
			["k", out],
			["hidden", "MH"],
			["pub", "MP"]
		]);
		return out;
	}
};

/** Plain data with a member each of two readers may not read and no `toJSON` of its own, as a run reads and writes it. */
export const snap = { a: 1, aOnly: "A", bOnly: "B", hidden: "H", deep: { x: 1, hidden: "H" } };

/** Plain data with no `toJSON` of its own. */
export const plain = { a: 1, hidden: "H", deep: { x: 1, hidden: "H" } };

/**
 * Writes through what the node's `toJSON` gives, as the module that owns the data.
 * @param {string} name - The export's name.
 * @returns {{wrote: *, own: *}} What the write left on the result, and on the module's own instance.
 */
export function writeBack(name) {
	const out = self.owner[name].toJSON();
	out.pub = 7;
	return { wrote: out.pub, own: box.pub };
}

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Changes a value the way code changes an object it owns: defines a member, defines one that cannot be changed, gives
 * it a prototype, and freezes it.
 * @param {object} value - The object to change.
 * @returns {object} What each change answered.
 */
export function exercise(value) {
	return {
		define: answer(() => Object.defineProperty(value, "z", { value: 1, enumerable: true, configurable: true }) && value.z),
		defineFixed: answer(() => Object.defineProperty(value, "z2", { value: 2 }) && value.z2),
		proto: answer(() => Reflect.setPrototypeOf(value, { injected: 1 }) && value.injected),
		freeze: answer(() => Object.isFrozen(Object.freeze(value))),
		after: answer(() => Reflect.ownKeys(value))
	};
}

/**
 * Changes what the node's `toJSON` gives, as the module that owns the data.
 * @param {string} name - The export's name.
 * @returns {object} What each change answered.
 */
export function ownWrites(name) {
	return exercise(self.owner[name].toJSON());
}
