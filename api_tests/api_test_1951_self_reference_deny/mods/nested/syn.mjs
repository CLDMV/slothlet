/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/nested/syn.mjs
 *	@Date: 2026-12-21T20:22:00-08:00 (1797913320)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:30:23-08:00 (1797917423)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * An object two levels down that reaches back to the top: the file-export shape the inline add is compared to
 * (#2006). A deny beneath `syn.x` must hold through `a.b.root`.
 */
const x = { secret: "s" };
x.a = { b: { root: x } };
export { x };
