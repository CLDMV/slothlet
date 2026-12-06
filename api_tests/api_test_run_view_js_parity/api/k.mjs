/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_js_parity/api/k.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T02:04:55-08:00 (1796551495)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class whose prototype holds a class and built-ins, for the run's view of them a run reads and
 * constructs through (#974): the class on the prototype is no node, so a run reads it through the framework's value
 * view of it, and so is the array it holds, whose brand calls answer through the view.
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
K.prototype.list = [1, 2, 3];
K.prototype.map = new Map([["a", 1]]);
K.prototype.date = new Date(1764931200000);
