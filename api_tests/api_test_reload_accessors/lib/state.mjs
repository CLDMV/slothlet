/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_accessors/lib/state.mjs
 *	@Date: 2026-12-20T02:42:35-08:00 (1797763355)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:04-08:00 (1798825144)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview State the reload-accessors fixture's modules share: how often each getter ran, what the current
 * getters answer and whether the throwing getters throw.
 * @module api_tests/api_test_reload_accessors/lib/state
 */

/**
 * The shared record, kept on the global object so every evaluation of the fixture's files, a reload's included, reads
 * the same one.
 */
export const state = (globalThis[Symbol.for("slothlet.test.reloadAccessors")] ??= {
	calls: 0,
	throwing: false,
	failure: new RangeError("the getter failed"),
	cur: { s: "value" },
	gcur: { s: "value" }
});
