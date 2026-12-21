/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_null_proto_label/box.mjs
 *	@Date: 2026-12-21T00:44:53-08:00 (1797842693)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:56:22-08:00 (1797846982)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A null-prototype object a file exports, for the rows that check the node shows as the object does.
 */

const m = Object.create(null);
m.v = 1;
m.self = m;
export default { m, other: 3 };
