/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1472_object_replace/api/data/inst.mjs
 *	@Date: 2026-12-18T01:07:57-08:00 (1797584877)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:22:13-08:00 (1797585733)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance a file's default export holds, with own data members and an accessor on its class.
 * @module api_test_1472_object_replace.api.data.inst
 */

export default new (class {
	constructor() {
		this.dx = 1;
		this.list = [1, 2];
	}
	get da() {
		return 1;
	}
	set da(value) {}
	run() {
		return "ran";
	}
})();
