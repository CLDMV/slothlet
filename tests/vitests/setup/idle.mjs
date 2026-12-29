/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/idle.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:05:59-08:00 (1798581959)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A settle wait for suites that let queued work drain before asserting.
 * @module tests/vitests/setup/idle
 */

/**
 * Let queued microtasks and timers drain a few turns.
 * @returns {Promise<void>} Resolved once four immediate turns have passed.
 */
export async function idle() {
	for (let index = 0; index < 4; index++) await new Promise((resolve) => setImmediate(resolve));
}
