/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_leaf_import_routes/api/cases/reach-cjs/importer/run.cjs
 *	@Date: 2026-12-07T04:40:31-08:00 (1796647231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T04:46:24-08:00 (1796647584)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reads the other leaf file with require.
 * @param {string} spec - The specifier.
 * @returns {*} What require gives.
 */
module.exports = function run(spec) {
	return require(spec);
};
