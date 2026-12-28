/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_awaiter/a.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {Promise<string>} What awaiting `b`'s thenable inside this call gives.
 */
export async function go(op, route) {
	return await self.b.give(op, route);
}

/** @returns {Promise<string>} What awaiting the thenable left on `globalThis` inside this call gives. */
export async function left() {
	return await globalThis.awaiterLeft;
}

/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {{then: function}} What `b` hands back, handed on.
 */
export function pass(op, route) {
	return self.b.give(op, route);
}

/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {Promise<string>} What awaiting `b`'s thenable gives in a `run()` this module opens.
 */
export async function inRun(op, route) {
	return await self.slothlet.context.run({ user: "a" }, async () => await self.b.give(op, route));
}
