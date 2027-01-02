/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2458_timer_during_load/api/zslow.mjs
 *	@Date: 2026-12-30T16:39:18-08:00 (1798677558)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:14:56-08:00 (1798679696)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The file still loading when the timer fires: its top-level await holds the build open past the outer timer.
 */

/** What the file exports before its await. @returns {string} A marker. */
export const early = () => "early";

await new Promise((resolve) => setTimeout(resolve, 500));

/** What the file exports once loaded. @returns {string} A marker. */
export const loaded = () => "zslow";
