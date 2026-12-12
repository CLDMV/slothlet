/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_getter_cycle/held.mjs
 *	@Date: 2026-12-12T02:51:42-08:00 (1797072702)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:16:46-08:00 (1797074206)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

class K {
	s = "S";
	parent = null;
}

const box = new K();
box.parent = box;
const held = {
	get inside() {
		return box;
	}
};

export { held };
