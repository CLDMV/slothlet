/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_table_member/api/callee/reg.mjs
 *	@Date: 2026-12-19T16:44:24-08:00 (1797727464)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:02:29-08:00 (1797728549)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the callee's code that registers its listeners on the shared emitter, each marking its run on
 * `globalThis.__s700MemberRuns`.
 */
import { bus } from "../../lib/bus.mjs";

/**
 * Register this file's listeners: one through `on`, one through `once`.
 * @returns {string} What was registered.
 */
export function register() {
	bus.on("evt", function memberListener() {
		globalThis.__s700MemberRuns = (globalThis.__s700MemberRuns ?? 0) + 1;
		return "member";
	});
	bus.once("once", function memberOnceListener() {
		globalThis.__s700MemberRuns = (globalThis.__s700MemberRuns ?? 0) + 1;
		return "member-once";
	});
	return "registered";
}

/**
 * Remove every listener this fixture registered.
 * @returns {string} A marker.
 */
export function clear() {
	bus.removeAllListeners();
	return "cleared";
}
