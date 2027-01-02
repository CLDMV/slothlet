/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_shared_back_lib/instance.mjs
 *	@Date: 2026-12-12T18:04:01-08:00 (1797127441)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:38-08:00 (1798824998)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One class instance two files share, whose child refers back to it.
 */
class Box {
	s = "S";
	child = null;
}

const box = new Box();
const child = { back: null };
box.child = child;
child.back = box;

export { box };
