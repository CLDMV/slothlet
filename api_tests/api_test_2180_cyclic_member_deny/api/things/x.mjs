/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_cyclic_member_deny/api/things/x.mjs
 *	@Date: 2026-12-22T16:53:41-08:00 (1797987221)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T17:07:43-08:00 (1797988063)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The data member set: a member of `conn` whose value points back up to `conn` itself, a member that does not, and a
 * hidden member that stays where it is.
 * @module api_test_2180_cyclic_member_deny.api.things.x
 */
const conn = { open: () => "done", hidden: 3 };
conn.self = conn;
export default { conn, plain: { one: 1 } };
