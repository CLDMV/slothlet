/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/legacy/reader.cjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:48-07:00 (1792304208)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview CommonJS leaf that requires a CommonJS sibling leaf raw (#626).
 * @module api_test_raw_leaf_import.legacy.reader
 */
const vault = require("./vault.cjs");

/**
 * Call the sibling's guarded function directly.
 * @returns {Promise<string>} The secret.
 */
async function direct() {
	return await vault.secret();
}

/**
 * Call the sibling's open function.
 * @returns {Promise<string>} "open".
 */
async function allowed() {
	return await vault.open();
}

module.exports = { direct, allowed };
