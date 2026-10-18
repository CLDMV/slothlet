/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/zstr/str.mjs
 *	@Date: 2026-10-18T07:58:59-07:00 (1792335539)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T09:00:20-07:00 (1792339220)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf whose object has its own toString (#626).
 * @module api_test_raw_leaf_import.zstr.str
 */

/**
 * An object that names itself when turned into a string.
 * @type {{toString: () => string}}
 */
export const named = {
	toString() {
		return "named";
	}
};
