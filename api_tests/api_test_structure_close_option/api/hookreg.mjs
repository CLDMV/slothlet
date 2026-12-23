/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/api/hookreg.mjs
 *	@Date: 2026-12-11T21:02:41-08:00 (1797051761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the handler's folder read answered, or the error it threw. */
let hookRead = null;
/** What closing the handler's `api` threw. */
let hookClose = null;

/**
 * Register the hook from inside the module, the way a module registers one.
 * @returns {boolean} True.
 */
export function register() {
	self.slothlet.hook.on("math.*:before", ({ api }) => {
		try {
			hookRead = { read: api.math };
		} catch (error) {
			hookRead = { error: `${error.constructor.name}: ${error.message}` };
		}
		return undefined;
	});
	return true;
}

/**
 * Register a hook whose handler closes the `api` it is handed.
 * @returns {boolean} True.
 */
export function registerClosing() {
	self.slothlet.hook.on("math.*:before", ({ api }) => {
		try {
			Object.freeze(api);
			hookClose = "closed";
		} catch (error) {
			hookClose = error.code ?? error.message;
		}
		return undefined;
	});
	return true;
}

/**
 * What the handler's read gave.
 * @returns {string} `read ok`, or the error it threw.
 */
export function hookSummary() {
	if (hookRead === null) return "hook never fired";
	if (hookRead.error) return hookRead.error;
	return "read ok";
}

/**
 * What closing the handler's `api` gave.
 * @returns {string|null} `closed`, or the code of the error it threw; null when the hook never fired.
 */
export function hookCloseResult() {
	return hookClose;
}
