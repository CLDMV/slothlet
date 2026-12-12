/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_pin_host_only/api/guest/tools.mjs
 *	@Date: 2026-11-28T21:47:46-08:00 (1795931266)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T21:50:38-08:00 (1795931438)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that tries the caller-identity utilities and the rule surfaces that could grant them.
 * @module api_test_pin_host_only/guest/tools
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The code a call throws with, or what it returns.
 * @param {() => *} fn - The call.
 * @returns {Promise<*>} The result or `{ code }`.
 * @private
 */
async function attempt(fn) {
	try {
		return await fn();
	} catch (error) {
		return { code: error?.code ?? String(error) };
	}
}

/**
 * Pin a callback to this module and run it.
 * @returns {Promise<*>} Who the target saw as its caller, or `{ code }`.
 */
export function pinSelf() {
	return attempt(() => self.slothlet.pin(() => self.target.who.me())());
}

/**
 * Bind a callback to the current flow and run it.
 * @returns {Promise<*>} The callback's result, or `{ code }`.
 */
export function bindSelf() {
	return attempt(() => self.slothlet.bind(() => "bound")());
}

/**
 * Pin a callback to this leaf's caller and run it.
 * @returns {Promise<*>} The callback's result, or `{ code }`.
 */
export function pinCaller() {
	return attempt(() => self.slothlet.pin.caller(() => "pinned")());
}

/**
 * Register a permission rule from module code.
 * @param {object} rule - The rule.
 * @returns {Promise<*>} The rule id, or `{ code }`.
 */
export function addRule(rule) {
	return attempt(() => self.slothlet.permissions.rules.add(rule));
}

/**
 * Mount an inline module under this one with a permissions option.
 * @param {string[]} allow - The allow list.
 * @returns {Promise<*>} `"ok"`, or `{ code }`.
 */
export function mountWith(allow) {
	return attempt(async () => {
		await self.slothlet.api.add("guest.sub", { exports: { x: () => 1 } }, { permissions: { allow } });
		return "ok";
	});
}
