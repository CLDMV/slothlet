/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1410_reload_root_change/m.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T07:19:52-08:00 (1797607192)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that awaits at its top level, so a reload of the fixture stays in flight for a while (#1410).
 * @module api_test_1410_reload_root_change.m
 */

// The reload's build re-imports this file and waits here, so the changes the suite makes after `reload()` was
// called land while the reload builds, never before it started and never after it settled.
await new Promise((resolve) => setTimeout(resolve, 60));

/**
 * @function value
 * @returns {string} `"m:value"`.
 */
export function value() {
	return "m:value";
}
