/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1420_root_inspect/data.mjs
 *	@Date: 2026-12-18T12:20:00+00:00 (1797596400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T12:49:35+00:00 (1797598175)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Module exporting the self-referring object of #1420, for the exported-shape control: eager adoption
 * stores a cycle member unwrapped, so this prints `[Circular *1]` where `up` leads back.
 */
const o = { a: 1, kids: [] };
for (let i = 0; i < 4; i++) o.kids.push({ i, up: o });
export { o };
