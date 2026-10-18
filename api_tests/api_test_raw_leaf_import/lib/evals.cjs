/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/lib/evals.cjs
 *	@Date: 2026-10-18T00:39:34-07:00 (1792309174)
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
 * @fileoverview Counts how many times each CommonJS leaf of the instance is evaluated (#626).
 * @module api_test_raw_leaf_import.lib.evals
 * @internal
 */
const counts = {};

/**
 * Count one evaluation.
 * @param {string} name - The leaf.
 * @returns {number} Its evaluations so far.
 */
function count(name) {
	counts[name] = (counts[name] ?? 0) + 1;
	return counts[name];
}

/**
 * How many times a leaf was evaluated.
 * @param {string} name - The leaf.
 * @returns {number} The count.
 */
function get(name) {
	return counts[name] ?? 0;
}

module.exports = { count, get };
