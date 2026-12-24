/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_named_exports/cycle.mjs
 *	@Date: 2026-12-23T11:00:00-08:00 (1798052400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:00:00-08:00 (1798052400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// An instance reached again through its own members, beside a named export (#2346).
class C {
	constructor() {
		this.v = "SECRET";
		this.fn = function fn() {};
	}
}

const instance = new C();
instance.me = instance;
instance.fn.self = instance;

export default instance;

export function extra() {
	return 1;
}
