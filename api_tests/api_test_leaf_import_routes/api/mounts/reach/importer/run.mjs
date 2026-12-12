/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_leaf_import_routes/api/mounts/reach/importer/run.mjs
 *	@Date: 2026-12-07T04:40:31-08:00 (1796647231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T04:46:25-08:00 (1796647585)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Reads the other leaf file by the specifier it is given.
 * @param {string} spec - The specifier.
 * @returns {Promise<string>} The value of the file's export.
 */
export async function run(spec) {
	return (await import(spec)).value;
}
