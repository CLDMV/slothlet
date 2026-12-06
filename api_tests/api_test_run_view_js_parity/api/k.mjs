/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_js_parity/api/k.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:05:17-08:00 (1796544317)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class whose prototype holds a class, for the run's view of it a run reads and constructs through
 * (#974): the class on the prototype is no node, so a run reads it through the framework's value view of it.
 * @module api_tests/api_test_run_view_js_parity/api/k
 */

export class K {}

class Inner {
	constructor(name) {
		this.name = name;
	}

	greet() {
		return "hi " + this.name;
	}
}
K.prototype.Inner = Inner;
