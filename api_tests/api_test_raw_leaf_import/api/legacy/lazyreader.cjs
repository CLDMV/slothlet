/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/legacy/lazyreader.cjs
 *	@Date: 2026-10-18T00:52:55-07:00 (1792309975)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:31-07:00 (1792310371)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview CommonJS leaf that requires a CommonJS sibling leaf only when called, outside the load (#626).
 * @module api_test_raw_leaf_import.legacy.lazyreader
 */

/**
 * Require the sibling now and call its guarded function.
 * @returns {Promise<string>} The secret.
 */
async function direct() {
	return await require("./vault.cjs").secret();
}

module.exports = { direct };
