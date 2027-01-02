/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_leaf_import_routes/api/cases/reach-cjs/importer/cached.cjs
 *	@Date: 2026-12-07T04:42:41-08:00 (1796647361)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:11-08:00 (1798825031)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reads the other leaf file's entry in require.cache.
 * @param {string} file - The absolute path.
 * @returns {*} The module.exports of the entry, or undefined when there is none.
 */
module.exports = function cached(file) {
	return require.cache[file]?.exports;
};
