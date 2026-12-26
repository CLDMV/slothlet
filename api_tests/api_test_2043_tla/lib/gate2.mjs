/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/gate2.mjs
 *	@Date: 2026-12-22T08:18:14-08:00 (1797956294)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:20:53-08:00 (1797956453)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What `shared2.mjs` waits on at its top level: a promise `arrived2.mjs` settles once `gamma.mjs` is
 * being evaluated.
 * @module api_test_2043_tla.lib.gate2
 */
export let open2;

export const gate2 = new Promise((resolve) => (open2 = resolve));
