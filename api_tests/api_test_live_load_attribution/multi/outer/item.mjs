/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_attribution/multi/outer/item.mjs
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

await pause(5);
// This load waits for another folder's load: the test hands it the instance's api.
await globalThis.__liveLoadAttribution?.inner.item.go();
await pause(30);

/** What the load delivered. */
export const v = 1;
