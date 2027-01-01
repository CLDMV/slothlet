/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_toplevel_callable_root/root.mjs
 *	@Date: 2026-11-11T12:19:09-08:00 (1794428349)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:07-08:00 (1798825267)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file at the root of the base folder whose default export is a function: the api itself is callable.
 * @module api_test_toplevel_callable_root/root
 */

/**
 * The api called as a function.
 * @returns {string} `"root"`.
 */
export default function root() {
	return "root";
}

export const extra = () => "extra";
