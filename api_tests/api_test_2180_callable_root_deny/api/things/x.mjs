/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_callable_root_deny/api/things/x.mjs
 *	@Date: 2026-12-25T23:11:50-08:00 (1798269110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T23:13:39-08:00 (1798269219)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const o = () => ({ secret: "s", pub: "p" });
const conn = {
	...o(),
	open() {
		return "o";
	},
	child: { ...o() },
	other: { ...o() }
};
conn.self = conn;
conn.child.up = conn;
export default { conn };
