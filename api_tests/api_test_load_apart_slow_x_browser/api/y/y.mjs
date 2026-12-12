/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_slow_x_browser/api/y/y.mjs
 *	@Date: 2026-12-08T10:28:07-08:00 (1796754487)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T10:35:52-08:00 (1796754952)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// The load's own top-level await: the load is in flight across it, and its continuation runs as the
// load's own code while other calls of the family resume.
await new Promise((resolve) => {
	globalThis.__loadApartSlowXReleaseY = resolve;
});

/** What the load delivered. */
export const value = "loaded";
