/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_leaf_import_routes/api/cases/query-static/importer/run.mjs
 *	@Date: 2026-12-07T04:40:31-08:00 (1796647231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:10-08:00 (1798825030)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { value } from "../target/t.mjs?x=1";

/**
 * Reads the other leaf file's value through a static import.
 * @returns {string} The value.
 */
export function run() {
	return value;
}
