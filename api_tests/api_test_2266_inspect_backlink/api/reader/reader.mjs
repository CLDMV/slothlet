/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2266_inspect_backlink/api/reader/reader.mjs
 *	@Date: 2026-12-30T15:48:55-08:00 (1798674535)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T16:09:30-08:00 (1798675770)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A generic reader for the mount-shape comparison: it walks a dotted path and reads the `secret` member at its end.
 */
import { self } from "@cldmv/slothlet/runtime";
import util from "node:util";
const { inspect } = util;

/**
 * Read `path.secret.s`, walking the dotted path.
 * @param {string} path - The dotted path to the object.
 * @returns {string} The value, or the error's name.
 */
export function readAt(path) {
	let node = self;
	for (const segment of path.split(".")) node = node[segment];
	try {
		return node.secret.s;
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What util.inspect prints for the node at `path`.
 * @param {string} path - The dotted path.
 * @param {number} [depth=3] - The depth.
 * @returns {string} The print.
 */
export function inspectAt(path, depth = 3) {
	let node = self;
	for (const segment of path.split(".")) node = node[segment];
	return inspect(node, { depth });
}

/**
 * #2266 probe: the descriptor route's answer at a dotted path, and whether its value's `secret.s` reads.
 * @param {string} path - The dotted path to the HOLDER.
 * @param {string|number} key - The member.
 * @returns {object} What the descriptor holds and what reading its value's `secret.s` answers.
 */
export function descriptorAt(path, key) {
	let node = self;
	for (const segment of path.split(".")) node = node[segment];
	const d = Object.getOwnPropertyDescriptor(node, key);
	const value = d?.value;
	let inner;
	try {
		inner = value?.secret?.s ?? "none";
	} catch (error) {
		inner = error.constructor.name;
	}
	return {
		has: d !== undefined,
		valueType: typeof value,
		isNode: value !== null && typeof value === "object" && Object.prototype.hasOwnProperty.call(value, "____slothletInternal"),
		inner
	};
}

/**
 * #2266 probe: what the element read of an array back-link hands, and what reads on it answer.
 * @param {string} path - The dotted path to the array.
 * @returns {object} What the element is and what its members answer.
 */
export function elementAt(path) {
	let node = self;
	for (const segment of path.split(".")) node = node[segment];
	const el = node[0];
	const out = { isProxy: false, keys: "err", secret: "err", inspectHasSecret: "err" };
	try {
		out.isProxy = util.types.isProxy(el);
	} catch (error) {
		out.isProxy = error.constructor.name;
	}
	try {
		out.keys = Object.keys(el).join("|");
	} catch (error) {
		out.keys = error.constructor.name;
	}
	try {
		out.secret = el.secret.s;
	} catch (error) {
		out.secret = error.constructor.name;
	}
	try {
		out.inspectHasSecret = inspect(el, { depth: 2 }).includes("secret");
	} catch (error) {
		out.inspectHasSecret = error.constructor.name;
	}
	return out;
}

/**
 * #2266 probe: what a member's descriptor holds on a node, stringified, and what inspect prints for the node itself.
 * @param {string} path - The dotted path to the node.
 * @param {string} member - The member.
 * @returns {object} The descriptor's stringified value and the inspect print.
 */
export function descriptorAndPrint(path, member) {
	let node = self;
	for (const segment of path.split(".")) node = node[segment];
	const out = {};
	try {
		const d = Object.getOwnPropertyDescriptor(node, member);
		out.descriptorValue = d === undefined ? "absent" : JSON.stringify(d.value);
	} catch (error) {
		out.descriptorValue = error.constructor.name;
	}
	try {
		out.print = inspect(node, { depth: 3 }).replace(/\n/g, " ");
	} catch (error) {
		out.print = error.constructor.name;
	}
	return out;
}

/**
 * #2266 probe: is the array's element the same node as the object's own, and what does its denied descriptor hold?
 * @param {string} arrayPath - The dotted path to the array.
 * @param {string} objectPath - The dotted path to the object.
 * @returns {object} The comparison and the descriptor.
 */
export function elementIdentity(arrayPath, objectPath) {
	const at = (p) => {
		let node = self;
		for (const segment of p.split(".")) node = node[segment];
		return node;
	};
	const el = at(arrayPath)[0];
	const obj = at(objectPath);
	const out = { same: "err", descriptorValue: "err", print: "err" };
	try {
		out.same = el === obj;
	} catch (error) {
		out.same = error.constructor.name;
	}
	try {
		const d = Object.getOwnPropertyDescriptor(el, "secret");
		out.descriptorValue = d === undefined ? "absent" : JSON.stringify(d.value);
	} catch (error) {
		out.descriptorValue = error.constructor.name;
	}
	try {
		out.print = inspect(el, { depth: 2 }).replace(/\n/g, " ").slice(0, 200);
	} catch (error) {
		out.print = error.constructor.name;
	}
	return out;
}

/**
 * #2266 probe: what util.inspect prints for an array at a dotted path.
 * @param {string} path - The dotted path.
 * @param {number} [depth=3] - The depth.
 * @returns {string} The print.
 */
export function printArrayAt(path, depth = 3) {
	let node = self;
	for (const segment of path.split(".")) node = node[segment];
	return inspect(node, { depth });
}
