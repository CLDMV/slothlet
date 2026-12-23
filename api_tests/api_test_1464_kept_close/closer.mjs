/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1464_kept_close/closer.mjs
 *	@Date: 2026-12-20T16:54:55-08:00 (1797814495)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:17:06-08:00 (1797815826)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the module keeps. @type {unknown} */
let keep = null;

/**
 * Keep a member of `self` as it is now, before its node has loaded.
 * @param {string} kind - What to keep: `leaf` keeps `instf.other`, `folder` keeps `vault`.
 * @returns {boolean} True.
 */
export function keepTarget(kind) {
	keep = kind === "folder" ? self.vault : self.instf.other;
	return true;
}

/**
 * Close what the module keeps, as the module's own call.
 * @param {string} kind - `freeze`, `seal` or `preventExtensions`.
 * @returns {string} `ok`, or the code (or name and message) of what it threw.
 */
export function closeKept(kind) {
	try {
		Object[kind](keep);
		return "ok";
	} catch (error) {
		return error?.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Close the member of `self` directly, as the module's own call.
 * @param {string} kind - `freeze`, `seal` or `preventExtensions`.
 * @param {string} which - What to close: `leaf` closes `instf.other`, `folder` closes `vault`.
 * @returns {string} `ok`, or the code (or name and message) of what it threw.
 */
export function closeDirect(kind, which) {
	try {
		Object[kind](which === "folder" ? self.vault : self.instf.other);
		return "ok";
	} catch (error) {
		return error?.code ?? `${error.constructor.name}: ${error.message}`;
	}
}

/**
 * Define a non-configurable member on what the module keeps, as the descriptor names it.
 * @param {object} descriptor - The descriptor to define `fixed` with.
 * @returns {string} `ok`, or the code (or name and message) of what it threw.
 */
export function defineKept(descriptor) {
	try {
		Object.defineProperty(keep, "fixed", descriptor);
		return "ok";
	} catch (error) {
		return error?.code ?? `${error.constructor.name}: ${error.message}`;
	}
}
