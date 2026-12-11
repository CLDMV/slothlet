/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_frozen_root_view/hookreg.mjs
 *	@Date: 2026-12-11T01:20:53-08:00 (1796980853)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T01:34:33-08:00 (1796981673)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the handler's folder read answered, or the error it threw. */
let hookRead = null;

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
 * What the handler's read gave.
 * @returns {string} `read ok`, or the error it threw.
 */
export function hookSummary() {
	if (hookRead === null) return "hook never fired";
	if (hookRead.error) return hookRead.error;
	return "read ok";
}

/**
 * Whether the handler's read answered the value given, as the root holds the member.
 * @param {*} value - The value to compare with.
 * @returns {boolean|null} Whether it is the same value; null when the hook never fired or threw.
 */
export function hookReadIs(value) {
	if (hookRead === null || hookRead.error) return null;
	return hookRead.read === value;
}
