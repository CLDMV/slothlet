/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_shared_two_files_lib/instance.mjs
 *	@Date: 2026-12-12T03:14:49-08:00 (1797074089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T03:16:48-08:00 (1797074208)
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

export { box };
