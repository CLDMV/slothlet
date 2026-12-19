/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/c/maker.mjs
 *	@Date: 2026-12-19T13:39:12-08:00 (1797716352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:09:34-08:00 (1797721774)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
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
 * `s` and reports what each call gave.
 * @type {Record<string, function(): *>}
 */
const KINDS = {
	value: () => 1,
	fn: () => () => "made",
	obj: () => ({ v: 1 }),
	reach: () => () => `get=${attempt(() => self.s.secret.get())} held=${attempt(() => self.s.secret.held())}`
};

/**
 * One way of creating a member, by its name.
 * @type {Record<string, function(object, *): *>}
 */
const CREATES = {
	assign: (node, value) => {
		node.made = value;
	},
	define: (node, value) => {
		Object.defineProperty(node, "made", { value, configurable: true, writable: true, enumerable: true });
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
