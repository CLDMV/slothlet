/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/child/syn.mjs
 *	@Date: 2026-12-21T20:22:00-08:00 (1797913320)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:30:22-08:00 (1797917422)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A child that points back at its parent: the file-export shape the inline add is compared to (#1951 review).
 * `child.me` is the object itself, one level down.
 */
const x = { secret: "s" };
x.child = {};
x.child.me = x;
export { x };
