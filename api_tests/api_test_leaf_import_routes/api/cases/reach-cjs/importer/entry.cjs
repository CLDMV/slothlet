/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_leaf_import_routes/api/cases/reach-cjs/importer/entry.cjs
 *	@Date: 2026-12-07T04:42:41-08:00 (1796647361)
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
 * Whether require.cache holds an entry for the file.
 * @param {string} file - The absolute path.
 * @returns {boolean} Whether it does.
 */
module.exports = function entry(file) {
	return Boolean(require.cache[file]);
};
