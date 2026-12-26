/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_placement/base/act.mjs
 *	@Date: 2026-12-19T10:52:21-08:00 (1797706341)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T11:17:15-08:00 (1797707835)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Changes members of the api root through `self`, by every route, for the root-placement suites (#1717):
 * each function answers `"done"` (or what the language answered, when it answered false) or the code of what it threw.
 * @module api_test_root_placement/base/act
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a change, answering `"done"`, `false` when the language refused it, or the code of what it threw.
 * @param {function(): *} change - The change.
 * @returns {string|boolean} Its answer.
 */
function answer(change) {
	try {
		const result = change();
		return result === false ? false : "done";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}

/**
 * Make one change to `self.<key>` by the route named.
 * @param {string} route - `assign`, `define`, `reflectSet`, `reflectDefine`, `assignMany`, `defineMany`, `delete` or
 *   `reflectDelete`.
 * @param {string} key - The member's key.
 * @param {*} [value] - The value written.
 * @returns {string|boolean} The change's answer.
 */
export function change(route, key, value) {
	const descriptor = { value, writable: true, enumerable: true, configurable: true };
	switch (route) {
		case "assign":
			return answer(() => {
				self[key] = value;
			});
		case "define":
			return answer(() => {
				Object.defineProperty(self, key, descriptor);
			});
		case "reflectSet":
			return answer(() => Reflect.set(self, key, value));
		case "reflectDefine":
			return answer(() => Reflect.defineProperty(self, key, descriptor));
		case "assignMany":
			return answer(() => {
				Object.assign(self, { [key]: value });
			});
		case "defineMany":
			return answer(() => {
				Object.defineProperties(self, { [key]: descriptor });
			});
		case "delete":
			return answer(() => {
				delete self[key];
			});
		default:
			return answer(() => Reflect.deleteProperty(self, key));
	}
}

/**
 * Define an accessor on `self.<key>`.
 * @param {string} key - The member's key.
 * @param {boolean} configurable - Whether it is configurable.
 * @returns {string|boolean} The definition's answer.
 */
export function defineAccessor(key, configurable) {
	return answer(() => {
		Object.defineProperty(self, key, { get: () => "got", configurable, enumerable: true });
	});
}

/**
 * Add a key to the `other` module's file node `other.tools`, by the route named.
 * @param {string} route - `assign`, `define`, `reflectSet` or `reflectDefine`.
 * @param {string} key - The key.
 * @returns {string|boolean} The change's answer.
 */
export function changeOther(route, key) {
	const box = self.other.tools;
	const descriptor = { value: 1, writable: true, enumerable: true, configurable: true };
	switch (route) {
		case "assign":
			return answer(() => {
				box[key] = 1;
			});
		case "define":
			return answer(() => {
				Object.defineProperty(box, key, descriptor);
			});
		case "reflectSet":
			return answer(() => Reflect.set(box, key, 1));
		default:
			return answer(() => Reflect.defineProperty(box, key, descriptor));
	}
}

/**
 * Read `self.<key>`.
 * @param {string} key - The member's key.
 * @returns {*} What it reads, or the code of what it threw.
 */
export function read(key) {
	try {
		const value = self[key];
		return value !== null && typeof value === "object" ? { ...value } : value;
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Read `self.<key>.v`.
 * @param {string} key - The member's key.
 * @returns {*} What it reads, or the code of what it threw.
 */
export function readV(key) {
	try {
		return self[key].v;
	} catch (error) {
		return error?.code ?? "threw";
	}
}
