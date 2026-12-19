/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1410_reload_root_change/t.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:28:41-08:00 (1797661721)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaves that arm a timer making a root change through `self` on a gate the suite sets (#1410).
 * @module api_test_1410_reload_root_change.t
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Arm a timer that waits for the gate the suite passes, then writes a root member through `self`. The timer is armed
 * before the reload starts, so its callback runs outside the build's flow: the write is the instance's, made while
 * the reload builds, and the new copy takes it at the swap (#1410).
 *
 * @function arm
 * @param {{promise: Promise<*>, done: function(): void}} gate - The gate the suite resolves once the reload is held.
 * @returns {string} `"t:armed"`.
 */
export function arm(gate) {
	setTimeout(async () => {
		await gate.promise;
		self.duringSelf = 9;
		gate.done();
	}, 0);
	return "t:armed";
}

/**
 * Arm a timer that waits for the gate the suite passes, then deletes a root member through `self` (see {@link arm}).
 *
 * @function armDelete
 * @param {{promise: Promise<*>, done: function(): void}} gate - The gate the suite resolves once the reload is held.
 * @returns {string} `"t:armed-delete"`.
 */
export function armDelete(gate) {
	setTimeout(async () => {
		await gate.promise;
		delete self.goneSelf;
		gate.done();
	}, 0);
	return "t:armed-delete";
}
