/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/platform-without-builtins.test.vitest.mjs
 *	@Date: 2026-11-29T23:07:50-08:00 (1796022470)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:19:47-08:00 (1796023187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview slothlet's ID helper on a platform without `crypto.getRandomValues`.
 *
 * @description
 * The generator is read once, as the helper loads. Without it IDs keep their shape, with the random part from
 * `Math.random()`. The case loads a fresh copy of the helper with the global taken away, and puts it back after.
 * @module tests/vitests/suites/helpers/platform-without-builtins
 */

import { describe, it, expect, vi, afterEach } from "vitest";

/**
 * Load a fresh copy of a helper with a global removed for the load.
 * @param {string} name - The global.
 * @param {string} specifier - The helper.
 * @returns {Promise<object>} The helper's exports.
 */
async function loadWithout(name, specifier) {
	const saved = Object.getOwnPropertyDescriptor(globalThis, name);
	delete globalThis[name];
	try {
		vi.resetModules();
		return await import(specifier);
	} finally {
		Object.defineProperty(globalThis, name, saved);
	}
}

afterEach(() => {
	vi.resetModules();
});

describe("platform without crypto.getRandomValues", () => {
	it("still makes IDs of the same shape, with the random part from Math.random", async () => {
		const { Utilities } = await loadWithout("crypto", "#helpers/utilities");
		const utils = new Utilities({ config: {}, debug: () => {}, clock: { now: () => 1790000000000 } });
		const a = utils.generateId();
		const b = utils.generateId("x");
		expect(a).toMatch(/^slothlet_1790000000000_[0-9a-z]{1,9}$/);
		expect(b).toMatch(/^x_1790000000000_[0-9a-z]{1,9}$/);
		expect(a.split("_")[2]).not.toBe(b.split("_")[2]);
	});
});
