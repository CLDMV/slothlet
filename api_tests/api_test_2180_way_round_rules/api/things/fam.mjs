/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_rules/api/things/fam.mjs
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

// An object with `n` members that each point back to it.
const family = (n) => {
	const t = { secret: "s", pub: "p" };
	for (let i = 0; i < n; i++) t[`k${i}`] = { v: i, parent: t };
	return t;
};
// As `family`, with each member also pointing at every other one.
const web = (n) => {
	const t = family(n);
	for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j) t[`k${i}`][`o${j}`] = t[`k${j}`];
	return t;
};
export default { fam8: family(8), fam16: family(16), fam40: family(40), web8: web(8), web16: web(16) };
