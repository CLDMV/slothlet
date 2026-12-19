/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1410_reload_root_change/m.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:28:40-08:00 (1797661720)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that holds a reload on a gate the suite sets while it builds (#1410).
 * @module api_test_1410_reload_root_change.m
 */

// The reload's build re-imports this file and waits here while the gate the suite holds is open, so the changes the
// suite makes land while the reload builds, deterministically: never before it started and never after it settled.
const hold = globalThis[Symbol.for("slothlet.test.reload-root-change.hold")];
if (hold) {
	hold.entered();
	await hold.promise;
}

/**
 * @function value
 * @returns {string} `"m:value"`.
 */
export function value() {
	return "m:value";
}
