/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/api/leaves/probe.mjs
 *	@Date: 2026-12-12T13:21:28-08:00 (1797110488)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:21:28-08:00 (1797110488)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that looks for a way to turn the freeze option on, and then tries to close a file's node.
 * @module api_test_structure_close_option.leaves.probe
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the hook handler found. */
let found = null;

/**
 * What a change answers: `ok`, or the code (or name) of what it threw.
 * @param {Function} change - The change.
 * @returns {string} The answer.
 */
function answer(change) {
	try {
		change();
		return "ok";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}

/**
 * The ways a module could try to switch the option on, each tried.
 * @param {object} root - What to look through: `self`, or an api a hook handed over.
 * @returns {object} What each try answered.
 */
function hunt(root) {
	return {
		inspectedConfig: answer(() => {
			root.slothlet.diag.inspect().config.api.mutations.freeze = true;
		}),
		configSlot: answer(() => {
			root.slothlet.config = { api: { mutations: { freeze: true } } };
		}),
		newKey: answer(() => {
			root.slothlet.freeze = true;
		}),
		mutations: answer(() => {
			root.slothlet.api.mutations = { freeze: true };
		}),
		closed: answer(() => Object.preventExtensions(root.pair))
	};
}

/**
 * Look for a way to turn the option on through `self`.
 * @returns {object} What each try answered.
 */
export function huntSelf() {
	return hunt(self);
}

/**
 * Register a hook whose handler looks through the api it is handed.
 * @returns {boolean} True.
 */
export function registerHook() {
	self.slothlet.hook.on("math.*:before", ({ api }) => {
		found = hunt(api);
		return undefined;
	});
	return true;
}

/**
 * What the handler found.
 * @returns {object|null} What each try answered, or null when the hook never fired.
 */
export function hookFound() {
	return found;
}
