/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_cycle/owner/owner.mjs
 *	@Date: 2026-12-21T15:56:48-08:00 (1797897408)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:09:50-08:00 (1798074590)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Data that holds itself, directly or through another object or an array: through the module's own
 * `toJSON`, as an exported class instance, as an own `toJSON` giving the same self-holding instance on each call, and
 * as plain exported objects, beside a plain object held twice with no cycle at all.
 * @module api_test_serialize_cycle/owner
 */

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

/** An instance that holds itself and answers a member through a `#private` getter, as the untouched sibling below. */
const siblingSelf = new PrivateSelf();

/** Data that holds itself beside a member the rules leave out, given as the serialization of `sib`. */
const sibData = { pub: 1, hidden: "H", x: siblingSelf };

/** A second instance of the same shape, for the plain export, so the two shapes' writes stay separate. */
const plainSelf = new PrivateSelf();
const plainData = { pub: 1, hidden: "H", x: plainSelf };

/** A `toJSON` whose result holds an untouched sibling that holds itself, beside the member the rules leave out. */
export const sib = { toJSON: () => sibData };
/** The same shape as plain exported data, with no `toJSON` of its own. */
export const sibPlain = plainData;
/** A `toJSON` whose result holds one self-holding object at two keys, beside the member the rules leave out. */
export const twinHold = { toJSON: () => ({ a: siblingSelf, b: siblingSelf, hidden: "H" }) };
