/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/legacy/esmreader.cjs
 *	@Date: 2026-10-17T21:34:46-07:00 (1792298086)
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
 * @fileoverview CommonJS leaf that requires an ES module leaf raw (#626).
 * @module api_test_raw_leaf_import.legacy.esmreader
 */
const store = require("../callee/store.mjs");

/**
 * Call the ES module leaf's guarded function directly.
 * @returns {Promise<string>} The key.
 */
async function direct() {
	return await store.default.readKey();
}

module.exports = { direct };
