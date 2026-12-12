/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_unloaded_write/writer/defs.mjs
 *	@Date: 2026-12-10T01:21:55-08:00 (1796894515)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T07:44:48-08:00 (1796917488)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Definitions a module makes on `holder.deep` through its own view of the api (#1256).
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a change and report its outcome.
 * @param {function(): *} change - The change.
 * @returns {string} `"done"`, or the code (or error name) it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(change) {
	try {
		change();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Define a member on `holder.deep` through `self`.
 * @param {string} key - The member's name.
 * @param {object} descriptor - The descriptor to define it with.
 * @returns {string} The outcome.
 * @example
 * defineDeep("alpha", { value: 5, writable: true, enumerable: true, configurable: true }); // "done"
 */
export function defineDeep(key, descriptor) {
	return attempt(() => Object.defineProperty(self.holder.deep, key, descriptor));
}

/**
 * Write a member of `holder.deep` through `self`.
 * @param {string} key - The member's name.
 * @param {*} value - The value to write.
 * @returns {string} The outcome.
 * @example
 * writeDeep("z", 1); // "done"
 */
export function writeDeep(key, value) {
	return attempt(() => {
		self.holder.deep[key] = value;
	});
}

/**
 * Read a member of `holder.deep` through `self`.
 * @param {string} key - The member's name.
 * @returns {*} What the member answers this module.
 * @example
 * readDeep("alpha"); // 5
 */
export function readDeep(key) {
	return self.holder.deep[key];
}

/**
 * Whether `holder.deep` holds a member, as this module sees it.
 * @param {string} key - The member's name.
 * @returns {boolean} Whether `key in` the node.
 * @example
 * hasDeep("alpha"); // true
 */
export function hasDeep(key) {
	return key in self.holder.deep;
}

/**
 * List `holder.deep`'s own member names, as this module sees them.
 * @returns {string[]} The names, in listing order.
 * @example
 * keysDeep(); // ["cfg", "ctx", "inner", "alpha"]
 */
export function keysDeep() {
	return Object.keys(self.holder.deep);
}
