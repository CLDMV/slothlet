/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_named_folder_inspect/ns/e/e.mjs
 *	@Date: 2026-12-09T17:44:52-08:00 (1796867092)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T17:44:52-08:00 (1796867092)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The file the folder composes as itself (Rule 8 with F04): the folder named `e` and its own-named file, whose
 * export is the folder's own member. Reading the member reads the folder, so `util.inspect` meets a node that is
 * its own member (#1275).
 * @module api_test_self_named_folder_inspect.ns.e
 */

/**
 * Answer 1.
 * @returns {number} 1.
 */
export function helper() {
	return 1;
}

export default helper;
