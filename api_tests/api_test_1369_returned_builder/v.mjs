/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_returned_builder/v.mjs
 *	@Date: 2026-12-20T08:20:20-08:00 (1797783620)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:27:46-08:00 (1797784066)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module `v` for the call-returned-thenable tests (#1369): the vault whose members the
 * `nested` module's inner then-getter reads, so the flow the read runs in is told by whether the read is
 * allowed. Under the rows' deny policy only `nested` may reach `v` — the leaf's own module — and the
 * caller module `f` may not, so a read governed by the caller is refused and one governed by the leaf is
 * allowed.
 *
 * @module api_tests/api_test_1369_returned_builder/v
 */

/**
 * The token the inner then-getter reads.
 * @type {string}
 * @public
 */
export const token = "t";
