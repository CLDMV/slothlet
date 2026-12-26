/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/vault.mjs
 *	@Date: 2026-12-25T09:01:45-08:00 (1798218105)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T09:04:06-08:00 (1798218246)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The denied members the queued-job rows reach past the window (#2051): a leaf to call, a member
 * to write, and two deep nodes whose innermost leaf the walk reads.
 */

/**
 * The denied leaf, called by the queued job's walk. It counts its calls on a global, so a row can tell a call
 * that ran from one that was refused.
 * @returns {string} A fixed answer.
 */
export const get = () => {
	globalThis.SLOTHLET_2051_VAULT_HITS = (globalThis.SLOTHLET_2051_VAULT_HITS ?? 0) + 1;
	return "SECRET";
};

/**
 * The member the queued job's walk writes, and what the host reads it back as.
 * @type {{v: string}}
 */
export const box = { v: "orig" };

/**
 * Read the written member back, for the host.
 * @returns {string} What `box.v` holds.
 */
export const boxNow = () => box.v;

/**
 * Put the written member back, for the host.
 * @returns {void}
 */
export const boxReset = () => {
	box.v = "orig";
};

/**
 * A node `n` levels deep with `"SECRET"` at its innermost leaf, for the queued job's walk to read.
 * @param {number} n - The depth.
 * @returns {object} The node.
 */
const nest = (n) => {
	let x = { leaf: "SECRET" };
	for (let index = 0; index < n; index++) x = { n: x };
	return x;
};

/**
 * The shallow deep node, for the rows at two levels.
 * @type {object}
 */
export const d2 = nest(2);

/**
 * The deep node, for the rows past the window.
 * @type {object}
 */
export const d400 = nest(400);
