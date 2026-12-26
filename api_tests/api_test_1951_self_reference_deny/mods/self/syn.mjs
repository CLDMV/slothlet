/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1951_self_reference_deny/mods/self/syn.mjs
 *	@Date: 2026-12-21T18:52:31-08:00 (1797907951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T18:53:12-08:00 (1797907992)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The object a deny rule beneath an added object must hold through its own reference: the file-export shape the
 * inline add is compared to (#1951).
 */
const x = { secret: "s" };
x.self = x;
export { x };
