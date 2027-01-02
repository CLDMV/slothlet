/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_mount/lib/answer.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:46-08:00 (1797740926)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The objects the module's Proxy answers `o` with, and the switch naming which: held on the global object
 * under a registered symbol, so a reload, which loads the module's files again, answers from the same switch.
 * @module api_test_module_proxy_mount.lib.answer
 */

const KEY = Symbol.for("slothlet.test.api_test_module_proxy_mount");

/**
 * The shared state: the two objects and which one is answered.
 * @returns {{one: object, two: object, which: string}} The state.
 */
function state() {
	globalThis[KEY] ??= { one: { deep: { x: "one" } }, two: { deep: { x: "two" } }, which: "one" };
	return globalThis[KEY];
}

/**
 * The object the Proxy answers `o` with now.
 * @returns {object} `one` or `two`.
 */
export function answer() {
	const shared = state();
	return shared[shared.which];
}

/**
 * Switch the object the Proxy answers.
 * @param {string} which - "one" or "two".
 * @returns {void}
 */
export function answerWith(which) {
	state().which = which;
}
