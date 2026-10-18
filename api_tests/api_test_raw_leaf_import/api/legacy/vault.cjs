/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/legacy/vault.cjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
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
 * @fileoverview CommonJS leaf whose function other files import or require raw (#626).
 * @module api_test_raw_leaf_import.legacy.vault
 */

const evals = require("../../lib/evals.cjs");
evals.count("vault");

/**
 * How many times this file was evaluated in the instance.
 * @returns {number} The count.
 */
function evaluations() {
	return evals.get("vault");
}

/**
 * The guarded operation.
 * @returns {string} The secret.
 */
function secret() {
	return "cjs-secret";
}

/**
 * An operation every caller may use.
 * @returns {string} "open".
 */
function open() {
	return "open";
}

module.exports = { secret, open, evaluations };
