/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/c/maker.mjs
 *	@Date: 2026-12-19T13:39:12-08:00 (1797716352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:41-08:00 (1798825301)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The creating module, mounted at `q`: it creates the member `made` on the first module's node
 * `p.store`, and reads, replaces and deletes it, reporting each outcome.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {string} `"done"` or the step's result, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(step) {
	try {
		const result = step();
		return typeof result === "string" ? result : "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * The value a member is created with, by its kind. `reach` is a function that calls two functions of the module at
 * `s` and reports what each call gave; `objfn` is an object whose function reads what `C`'s rules refuse `C`, so
 * whoever calls it is answered what `C`'s standing decides.
 * @type {Record<string, function(): *>}
 */
const KINDS = {
	value: () => 1,
	fn: () => () => "made",
	obj: () => ({ v: 1 }),
	objfn: () => ({ run: () => `run=${attempt(() => self.s.secret.get())}` }),
	reach: () => () => `get=${attempt(() => self.s.secret.get())} held=${attempt(() => self.s.secret.held())}`
};

/**
 * One way of creating a member, by its name.
 * @type {Record<string, function(object, *): *>}
 */
const CREATES = {
	assign: (node, value, key = "made") => {
		node[key] = value;
	},
	define: (node, value, key = "made") => {
		Object.defineProperty(node, key, { value, configurable: true, writable: true, enumerable: true });
	}
};

/**
 * Create the member `made` on the first module's node, where it does not exist yet.
 * @param {string} kind - A key of KINDS.
 * @param {string} [route="assign"] - How: a key of CREATES.
 * @returns {string} Its outcome.
 * @example
 * create("value");
 */
export function create(kind, route = "assign") {
	return attempt(() => CREATES[route](self.p.store, KINDS[kind]()));
}

/**
 * The symbol the symbol-keyed member is created under, shared with the other modules through the registry.
 * @type {symbol}
 */
export const madeSymbol = Symbol.for("write-created-cross.made");

/**
 * Create a symbol-keyed member on the first module's node, where it does not exist yet.
 * @param {string} [route="assign"] - How: a key of CREATES, at the symbol's key.
 * @returns {string} Its outcome.
 * @example
 * createSymbolic();
 */
export function createSymbolic(route = "assign") {
	return attempt(() => CREATES[route](self.p.store, 1, madeSymbol));
}

/**
 * Read the symbol-keyed member back.
 * @returns {string} What it holds, or the error code the read was refused with.
 * @example
 * readSymbolic(); // "1"
 */
export function readSymbolic() {
	return attempt(() => String(self.p.store[madeSymbol]));
}

/**
 * The state the accessor halves of `made` share: the setter's write lands here, in this module, and the getter
 * reports what `C`'s rules decide for `C` beside it.
 */
let accessorHeld = null;

/**
 * Create the member `made` as an accessor on the first module's node: the getter reports what the module at `s`
 * answers `C` (so whoever runs the half is answered `C`'s standing), and the setter writes this module's state.
 * @returns {string} Its outcome.
 * @example
 * createAccessor(); // "done"
 */
export function createAccessor() {
	return attempt(() => {
		Object.defineProperty(self.p.store, "made", {
			get: () => `made:${attempt(() => self.s.secret.get())}:${accessorHeld === null ? "unset" : String(accessorHeld)}`,
			set: (value) => {
				accessorHeld = value;
			},
			configurable: true,
			enumerable: true
		});
	});
}

/**
 * What the accessor's setter has written, read in this module.
 * @returns {string} The value, or `"unset"` while none is.
 * @example
 * accessorHeldValue(); // "2"
 */
export function accessorHeldValue() {
	return accessorHeld === null ? "unset" : String(accessorHeld);
}

/**
 * Read the member `made` back: a function is called.
 * @returns {string} What it holds, or the error code the read was refused with.
 * @example
 * readMade();
 */
export function readMade() {
	return attempt(() => {
		const value = self.p.store.made;
		if (typeof value === "function") return String(value());
		if (value !== null && typeof value === "object") return String(value.v);
		return String(value);
	});
}

/**
 * Replace the member `made`.
 * @returns {string} Its outcome.
 * @example
 * replaceMade();
 */
export function replaceMade() {
	return attempt(() => {
		self.p.store.made = 2;
	});
}

/**
 * Delete the member `made`.
 * @returns {string} Its outcome.
 * @example
 * deleteMade();
 */
export function deleteMade() {
	return attempt(() => {
		if (!delete self.p.store.made) throw new Error("NOT_DELETED");
	});
}

/**
 * Add an element to the first module's array.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * pushList(); // "done"
 */
export function pushList() {
	return attempt(() => {
		self.p.store.list.push(2);
	});
}

/**
 * Add the key `extra` to the first module's data object.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * addExtra(); // "done"
 */
export function addExtra() {
	return attempt(() => {
		self.p.store.data.extra = 1;
	});
}

/**
 * Create the member `made` on this module's own node.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * createOwn(); // "done"
 */
export function createOwn() {
	return attempt(() => {
		self.q.maker.made = 1;
	});
}

/**
 * A value with one field and a method on its prototype, as a class instance has.
 */
class Box {
	v = 1;

	/**
	 * A method of the instance's class.
	 * @returns {string} `"boxed"`.
	 * @example
	 * new Box().hello(); // "boxed"
	 */
	hello() {
		return "boxed";
	}
}

/**
 * Create a class instance on the first module's node.
 * @returns {string} Its outcome.
 * @example
 * createInstance(); // "done"
 */
export function createInstance() {
	return attempt(() => {
		self.p.store.inst = new Box();
	});
}

/**
 * Write a plain value over the member `made`.
 * @param {number|string} value - The value.
 * @returns {string} Its outcome.
 * @example
 * overwriteMade(5); // "done"
 */
export function overwriteMade(value) {
	return attempt(() => {
		self.p.store.made = value;
	});
}

/**
 * Set `v` on the object held at `made`.
 * @returns {string} Its outcome.
 * @example
 * setMadeV(); // "done"
 */
export function setMadeV() {
	return attempt(() => {
		self.p.store.made.v = 3;
	});
}

/**
 * The values a member is created with where the node is named by its path.
 * @type {Record<string, function(): *>}
 */
const SHAPES = {
	value: () => 1,
	big: () => ({ v: 1, only: 1, o: { w: 1, n: { x: 1 } } }),
	map: () => new Map([["k", 1]]),
	set: () => new Set([1]),
	date: () => new Date(0)
};

/**
 * Create or write a member of the node at a path.
 * @param {string} at - The node's api path.
 * @param {string} key - The member.
 * @param {string} shape - A key of SHAPES.
 * @returns {string} Its outcome.
 * @example
 * makeAt("p.store", "made", "big"); // "done"
 */
export function makeAt(at, key, shape) {
	return attempt(() => {
		at.split(".").reduce((node, part) => node[part], self)[key] = SHAPES[shape]();
	});
}

/**
 * Delete a member of the node at a path.
 * @param {string} at - The node's api path.
 * @param {string} key - The member.
 * @returns {string} Its outcome.
 * @example
 * deleteAt("p.store.made", "v"); // "done"
 */
export function deleteAt(at, key) {
	return attempt(() => {
		if (!delete at.split(".").reduce((node, part) => node[part], self)[key]) throw new Error("NOT_DELETED");
	});
}
