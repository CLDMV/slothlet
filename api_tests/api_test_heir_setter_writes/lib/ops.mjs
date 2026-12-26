/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_setter_writes/lib/ops.mjs
 *	@Date: 2026-12-11T23:19:02-08:00 (1797059942)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T23:19:02-08:00 (1797059942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The objects the rows write through and the writes they make, run on nodes and on plain objects alike: the plain
 * objects' answers are the expected ones.
 * @module api_test_heir_setter_writes.lib.ops
 */

export const SYMBOL = Symbol.for("slothlet.test.heir.setter.sy");
export const CLASS_SYMBOL = Symbol.for("slothlet.test.heir.setter.cy");

/**
 * The objects the writes go through. Every setter and trap stores on its receiver and writes `9` to `z` of the object
 * `reach()` answers, the way a module's accessor writes another object it kept.
 * @param {function(): object} reach - The object the code in a setter or trap writes to.
 * @returns {{a: object, c: object, prox: object, other: object}} An object with a string-keyed and a symbol-keyed setter, an
 *   instance of a class with the same two, a Proxy whose `set` trap writes, and the object they write to.
 */
export function make(reach) {
	const a = {
		x: 7,
		set sx(value) {
			this.n = value;
			reach().z = 9;
		},
		set [SYMBOL](value) {
			this.n = value;
			reach().z = 9;
		}
	};
	class Box {
		set cx(value) {
			this.n = value;
			reach().z = 9;
		}
		set [CLASS_SYMBOL](value) {
			this.n = value;
			reach().z = 9;
		}
	}
	const prox = new Proxy(
		{},
		{
			set(target, key, value, receiver) {
				reach().z = 9;
				return Reflect.set(target, key, value, receiver);
			}
		}
	);
	return { a, c: new Box(), prox, other: { z: 1 } };
}

/** The writes: the object a heir is made of, the member written, and the write. */
export const KINDS = {
	"a string-keyed setter": { from: (o) => o.a, key: "n", set: (heir) => (heir.sx = 2) },
	"a symbol-keyed setter": { from: (o) => o.a, key: "n", set: (heir) => (heir[SYMBOL] = 2) },
	"a class's string-keyed setter": { from: (o) => o.c, key: "n", set: (heir) => (heir.cx = 2) },
	"a class's symbol-keyed setter": { from: (o) => o.c, key: "n", set: (heir) => (heir[CLASS_SYMBOL] = 2) },
	// A write reaching a module's own Proxy through an object inheriting from its node does not run the Proxy's traps: the heir takes
	// the member as a data member of its own (see `writeOnReceiver`, #1278). Plain JS would run the `set` trap, so the object the
	// Proxy's trap writes to is expected untouched.
	"a module's own Proxy, the documented exception (#1278)": { from: (o) => o.prox, key: "q", set: (heir) => (heir.q = 2), trapRuns: false }
};

/**
 * Make one write through an object that inherits from a node (or from a plain object, for the expected answer).
 * @param {string} kind - A key of KINDS.
 * @param {{a: object, c: object, prox: object, other: object}} o - The objects, nodes or plain.
 * @returns {Array<*>} What the write threw (its code, or the error's class) or that it was taken, and whether the heir holds the member it wrote, and its value.
 */
export function write(kind, o) {
	const { from, key, set } = KINDS[kind];
	const heir = Object.create(from(o));
	let outcome = "taken";
	try {
		set(heir);
	} catch (error) {
		outcome = error.code ?? error.constructor.name;
	}
	return [outcome, Object.hasOwn(heir, key), heir[key]];
}

/**
 * What the objects hold, as the rows compare it.
 * @param {{a: object, c: object, prox: object, other: object}} o - The objects.
 * @returns {{z: *, a: *, c: *}} `z` of the object the code writes, and `n` of the two objects with setters.
 */
export function snap(o) {
	return { z: o.other.z, a: o.a.n, c: o.c.n };
}

/**
 * Make a member read-only, delete it, then write it through an object inheriting from the object, as plain JS does: a
 * deleted member leaves the heir's write its own.
 * @param {object} obj - The object.
 * @returns {Array<*>} Whether it was deleted, what the write threw or that it was taken, the heir's own member, and whether the
 *   object still holds it.
 */
export function deleteReadOnly(obj) {
	Object.defineProperty(obj, "ro", { value: 1, writable: false, enumerable: true, configurable: true });
	const deleted = delete obj.ro;
	const heir = Object.create(obj);
	let outcome = "taken";
	try {
		heir.ro = 2;
	} catch (error) {
		outcome = error.constructor.name;
	}
	return [deleted, outcome, Object.getOwnPropertyDescriptor(heir, "ro")?.value, "ro" in obj];
}
