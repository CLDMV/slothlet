/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_top_owner/api/leaf.mjs
 *	@Date: 2026-12-16T02:11:09-08:00 (1797415869)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T02:25:07-08:00 (1797416707)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The base module's leaf that creates members at the top of `self` and uses them, reporting each
 * outcome (#1483).
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} What the step gave, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(step) {
	try {
		const result = step();
		return result === undefined ? "done" : result;
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Define an accessor member at the top of `self`.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * defineAcc(); // "done"
 */
export function defineAcc() {
	return attempt(() => {
		Object.defineProperty(self, "acc", { get: () => 1, set() {}, enumerable: true, configurable: true });
	});
}

/**
 * Assign an object member at the top of `self`.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * assignMade(); // "done"
 */
export function assignMade() {
	return attempt(() => {
		self.made = { v: 1 };
	});
}

/**
 * Define an object member with a value descriptor at the top of `self`.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * defineGiven(); // "done"
 */
export function defineGiven() {
	return attempt(() => {
		Object.defineProperty(self, "given", { value: { v: 2 }, writable: true, enumerable: true, configurable: true });
	});
}

/**
 * Define an object member with a value descriptor at the top of `self`, as `defineGiven` does, under a name the
 * host may take away and re-create (#1483).
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * defineAcc2(); // "done"
 */
export function defineAcc2() {
	return attempt(() => {
		Object.defineProperty(self, "acc2", { value: { v: 1 }, writable: true, enumerable: true, configurable: true });
	});
}

/**
 * Assign an object member at the top of `self`, as `assignMade` does, under a name the host may take away and
 * re-create (#1483).
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * assignMade2(); // "done"
 */
export function assignMade2() {
	return attempt(() => {
		self.made2 = { v: 1 };
	});
}

/**
 * Read a member created at the top of `self`.
 * @param {string} name - `"acc"`, `"made"`, `"given"`, `"acc2"` or `"made2"`.
 * @returns {string|number} What it holds, or the error code the read was refused with.
 * @example
 * read("acc"); // 1
 */
export function read(name) {
	return attempt(() => {
		if (name === "acc") return self.acc;
		if (name === "made") return self.made.v;
		if (name === "acc2") return self.acc2.v;
		if (name === "made2") return self.made2.v;
		return self.given.v;
	});
}

/**
 * Write the accessor member at the top of `self`, which its setter absorbs.
 * @returns {string} `"done"` (the setter ran), or the error code it was refused with.
 * @example
 * writeAcc(); // "done"
 */
export function writeAcc() {
	return attempt(() => {
		self.acc = 2;
	});
}

/**
 * Delete a member created at the top of `self`.
 * @param {string} name - The member.
 * @returns {boolean|string} Whether the delete was made, or the error code it was refused with.
 * @example
 * remove("acc"); // true
 */
export function remove(name) {
	return attempt(() => {
		if (!delete self[name]) return false;
		return true;
	});
}
