/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_build_window/paused/paused.mjs
 *	@Date: 2026-12-11T21:10:00-08:00 (1797052200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:10:00-08:00 (1797052200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose load waits for the test to release it: the instance is mid-build until then.
 * @module api_test_build_window/paused
 */

// The test takes the release function from here once the load has started, and calls it to let the build end.
await new Promise((resolve) => {
	globalThis.__buildWindowRelease = resolve;
});

/** What the load delivered. */
export const up = true;
