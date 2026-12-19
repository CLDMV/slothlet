/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_self_cycle/box.mjs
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
	parent = null;
	mark() {
		return "M";
	}
}

const box = new K();
box.parent = box;

export { box };
