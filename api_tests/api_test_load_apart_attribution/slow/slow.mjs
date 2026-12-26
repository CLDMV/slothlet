/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_attribution/slow/slow.mjs
 *	@Date: 2026-12-08T04:33:29-08:00 (1796733209)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T05:26:02-08:00 (1796736362)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The load's own top-level await: the load is in flight across it, and its continuation runs as the
// load's own code while the calls that asked for the load wait for it.
await pause(120);

/** What the load delivered. */
export const value = "loaded";
