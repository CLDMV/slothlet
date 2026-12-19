/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1631_root_new_member/api/act.mjs
 *	@Date: 2026-12-19T01:25:18-08:00 (1797672318)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T01:34:21-08:00 (1797672861)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The base module's leaf that creates new members at the top of `self`, one per form, and reads them
 * back (#1631).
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
 * Create a new function member at the top of `self` by assignment.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * assignFn(); // "done"
 */
export function assignFn() {
	return attempt(() => {
		self.xa = () => 1;
	});
}

/**
 * Create a new function member at the top of `self` by definition.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * defineFn(); // "done"
 */
export function defineFn() {
	return attempt(() => {
		Object.defineProperty(self, "xb", { value: () => 1, writable: true, enumerable: true, configurable: true });
	});
}

/**
 * Create a new primitive member at the top of `self` by assignment.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * assignPrim(); // "done"
 */
export function assignPrim() {
	return attempt(() => {
		self.xc = 1;
	});
}

/**
 * Create a new primitive member at the top of `self` by definition.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * definePrim(); // "done"
 */
export function definePrim() {
	return attempt(() => {
		Object.defineProperty(self, "xd", { value: 1, writable: true, enumerable: true, configurable: true });
	});
}

/**
 * Create a new function member at the top of the `self` a full-isolation run hands out; the run is opened on this
 * leaf by the host.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * runAssign(); // "done"
 */
export function runAssign() {
	return attempt(() => {
		self.xe = () => 1;
	});
}

/**
 * Read a member created at the top of `self`.
 * @param {string} name - `"xa"`, `"xb"`, `"xc"`, `"xd"` or `"xe"`.
 * @returns {number|string} What it holds — a function member called, a primitive as it is — or the error code the
 *   read was refused with.
 * @example
 * read("xa"); // 1
 */
export function read(name) {
	return attempt(() => {
		const value = self[name];
		return typeof value === "function" ? value() : value;
	});
}
