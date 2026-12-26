/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_removed_record/lib/state.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:38-08:00 (1797814298)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The state the removed-record fixture's modules share: whether the module still holds the getter.
 * @module api_tests/api_test_getter_removed_record/lib/state
 */

/**
 * The shared record, kept on the global object so every evaluation of the fixture's files, a reload's included, reads
 * the same one.
 */
export const state = (globalThis[Symbol.for("slothlet.test.removedRecord")] ??= { withGetter: true, withData: true });
