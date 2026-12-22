/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/holder/syn.mjs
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
 * A function member that holds the object: the file-export shape the inline add is compared to (#1951 review). A
 * function keeps its own members, so the reference `fn.owner` must answer as the node the same way an object's
 * `self` does.
 */
function fn() {}
const x = { secret: "s", fn };
fn.owner = x;
export { x };
