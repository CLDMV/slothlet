/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_node_prototype_kinds/kinds.mjs
 *	@Date: 2026-12-08T02:48:13-08:00 (1796726893)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T02:56:15-08:00 (1796727375)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Every kind of function a module can export, as the issue's module has them: an arrow, a class, a plain
 * function and a bound one. Each is frozen in place, so the set is the same for every build.
 */
export const kinds = Object.freeze({
	arrow: () => "ARROW",
	klass: class Klass {},
	plain: function plain() {},
	bound: function bound() {}.bind(null)
});
