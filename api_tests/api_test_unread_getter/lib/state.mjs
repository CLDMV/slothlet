/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/lib/state.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:17-08:00 (1798825277)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The state the unread-getter fixture's modules share: what each getter ran, which throw, the promise
 * one answers, and the function a row stashed for another module.
 * @module api_tests/api_test_unread_getter/lib/state
 */

/**
 * The shared record, kept on the global object so every evaluation of the fixture's files, a reload's included, reads
 * the same one.
 */
export const state = (globalThis[Symbol.for("slothlet.test.unreadGetter")] ??= {
	runs: {},
	throwing: {},
	flip: true,
	promise: null,
	fail: null,
	stashed: null
});
