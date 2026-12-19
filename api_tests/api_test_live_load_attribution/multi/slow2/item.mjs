/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_attribution/multi/slow2/item.mjs
 *	@Date: 2026-12-12T06:51:24-08:00 (1797087084)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T06:51:24-08:00 (1797087084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The load is in flight across this wait.
await pause(40);

/** What the load delivered. */
export const v = 1;

/**
 * A callable member, for a call that starts the load and settles once it ran.
 * @returns {number} One.
 */
export const go = () => 1;
