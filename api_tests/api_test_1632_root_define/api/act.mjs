/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1632_root_define/api/act.mjs
 *	@Date: 2026-12-19T01:25:22-08:00 (1797672322)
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
 * @fileoverview The base module's leaf that defines members at the top of `self` and reads them back (#1632).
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
 * Define a function member at the top of `self` with a value descriptor.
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
 * Define an object member at the top of `self` with a value descriptor.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * defineObj(); // "done"
 */
export function defineObj() {
	return attempt(() => {
		Object.defineProperty(self, "xo", { value: { v: 3 }, writable: true, enumerable: true, configurable: true });
	});
}

/**
 * Define a function member at the top of the `self` a full-isolation run hands out; the run is opened on this leaf
 * by the host.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * runDefine(); // "done"
 */
export function runDefine() {
	return attempt(() => {
		Object.defineProperty(self, "xr", { value: () => 1, writable: true, enumerable: true, configurable: true });
	});
}

/**
 * Read a member defined at the top of `self`.
 * @param {string} name - `"xb"`, `"xo"` or `"xr"`.
 * @returns {number|string} What it holds — a function member called, an object's `v` — or the error code the read
 *   was refused with.
 * @example
 * read("xb"); // 1
 */
export function read(name) {
	return attempt(() => {
		const value = self[name];
		return typeof value === "function" ? value() : value.v;
	});
}
