/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_rules/api/things/b.mjs
 *	@Date: 2026-12-25T23:11:50-08:00 (1798269110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T23:13:44-08:00 (1798269224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const small = {
	f0: 0,
	f1: 1,
	f2: 2,
	f3: 3,
	fn() {
		return 1;
	},
	child: { v: 1 }
};
small.self = small;
small.child.up = small;
const looped = { f0: 0, f1: 1 };
looped.self = looped;
looped.list = [looped];
const listed = { f0: 0, f1: 1 };
listed.list = [listed];
const fz = { secret: "s", pub: "p", child: { kid: { secret: "s" } } };
fz.self = fz;
Object.freeze(fz.child.kid);
Object.freeze(fz.child);
Object.freeze(fz);
export default { small, looped, listed, fz };
