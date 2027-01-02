/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_apart_attribution/never/never.mjs
 *	@Date: 2026-12-08T04:26:58-08:00 (1796732818)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:02-08:00 (1798825082)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// A load that never settles: its top-level await never resolves.
await new Promise(() => {});

/** Never reached. */
export const value = "loaded";
