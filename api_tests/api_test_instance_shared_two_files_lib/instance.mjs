/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_shared_two_files_lib/instance.mjs
 *	@Date: 2026-12-12T03:14:49-08:00 (1797074089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:39-08:00 (1798824999)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

class K {
	s = "S";
	parent = null;
}

const box = new K();
box.parent = box;

export { box };
