/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_context_gate/api/g/hold.mjs
 *	@Date: 2026-12-19T20:27:10+00:00 (1797712030)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:27:10+00:00 (1797712030)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose load is in flight at a gate the test holds. The top level reports its arrival on the
 * page's load gate and then awaits the gate, so the load runs on exactly when the test opens it — there is no timer
 * at the top level, so nothing the load registers races a reload that lands while it is held (#1709). The gate is
 * read off `globalThis`, so the copy the instance loads and the test share the one object; with no gate armed the
 * load runs on at once.
 *
 * @module api_tests/api_test_live_load_context_gate/api/g/hold
 */

globalThis.__liveLoadGate?.arrive();
await globalThis.__liveLoadGate?.done;

/** What the load delivered. */
export const v = "loaded";
