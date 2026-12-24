/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2393_instance_deep_write/module/inst.mjs
 *	@Date: 2026-12-27T20:26:06-08:00 (1798431966)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:26:06-08:00 (1798431966)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** A service a file exports as an instance: every load of the file makes a new one. */
class Service {
	n = 1;
	o = { a: 1 };
	list = [1];
}

export const inst = new Service();
