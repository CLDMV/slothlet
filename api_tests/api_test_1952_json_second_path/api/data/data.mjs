/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1952_json_second_path/api/data/data.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T14:58:50-08:00 (1798671530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1952): two exported objects. The host assigns one at a second path on the
 * other (`api.data.box.p = api.data.plain`), and a rule denies a reader the member `a` of the first one.
 */

/** The object the host assigns `plain` onto, under `p`. */
export const box = { own: 1 };

/** The object the rule denies `a` of, and the one the host assigns at the second path. */
export const plain = { a: 1, b: 2 };
