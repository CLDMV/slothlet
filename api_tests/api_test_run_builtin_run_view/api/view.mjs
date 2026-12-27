/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_run_view/api/view.mjs
 *	@Date: 2026-12-27T13:06:17-08:00 (1798405577)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:49:26-08:00 (1798408166)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `DataView` subclass with a member of its own and a method of its class, exported as its default.
 * @module api_tests/api_test_run_builtin_run_copy/api/view
 */
class View extends DataView {
	box = { pw: "P" };
	hi() {
		return 1;
	}
}
export default new View(new ArrayBuffer(16));
