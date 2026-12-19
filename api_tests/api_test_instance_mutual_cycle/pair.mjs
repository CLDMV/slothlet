/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_mutual_cycle/pair.mjs
 *	@Date: 2026-12-12T02:39:11-08:00 (1797071951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:16:47-08:00 (1797074207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

class K {
	s = "S";
	other = null;
}

const left = new K();
const right = new K();
left.other = right;
right.other = left;

export default { left, right };
