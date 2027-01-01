/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_folder_dedupe/e/e/x.mjs
 *	@Date: 2026-11-11T21:25:45-08:00 (1794461145)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:35:42-08:00 (1798824942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `e/e/x.mjs` of the same-named folder fixture (#743): reached at `api.e.x`.
 * @module api_test_folder_dedupe.e.x
 * @memberof module:api_test_folder_dedupe
 */

/**
 * The api path this function is reached at.
 * @function where
 * @memberof module:api_test_folder_dedupe.e.x
 * @returns {string} "e.x.where"
 * @example
 * api.e.x.where(); // "e.x.where"
 */
export function where() {
	return "e.x.where";
}
