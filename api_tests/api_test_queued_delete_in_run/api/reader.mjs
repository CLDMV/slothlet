/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_queued_delete_in_run/api/reader.mjs
 *	@Date: 2026-12-12T09:57:39-08:00 (1797098259)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:57:39-08:00 (1797098259)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that changes the `deep` folder through `self`, so a test can make the same change by module
 * code as by the host.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Load the module itself, so a lazy instance has it ready.
 * @returns {boolean} `true`.
 * @example
 * warm(); // true
 */
export function warm() {
	return true;
}

/**
 * Delete `deep.alpha` through `self`.
 * @returns {boolean} What the delete answered.
 * @example
 * drop(); // true
 */
export function drop() {
	return delete self.deep.alpha;
}

/**
 * Assign `deep.gamma` through `self`.
 * @returns {boolean} `true`.
 * @example
 * write(); // true
 */
export function write() {
	self.deep.gamma = 3;
	return true;
}

/**
 * Define `deep.delta` through `self`.
 * @returns {boolean} `true`.
 * @example
 * define(); // true
 */
export function define() {
	Object.defineProperty(self.deep, "delta", { value: 4, writable: true, enumerable: true, configurable: true });
	return true;
}

/**
 * Load the `deep` folder and say what `deep.<key>` is, as this module sees it.
 * @param {string} key - The member's name.
 * @returns {Promise<string>} The member's type.
 * @example
 * await look("alpha"); // "function"
 */
export async function look(key) {
	await self.deep.beta();
	return typeof self.deep[key];
}
