/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/other/deep.mjs
 *	@Date: 2026-12-22T13:08:29-08:00 (1797973709)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T13:57:29-08:00 (1797976649)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The second module whose deny is to hold at the bottom of Node's own deep recursion (#2051).
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Walk `deep.d300` to its innermost member and read it, from this module.
 * @returns {number} What the innermost member holds.
 */
export function peek() {
	let node = self.deep.d300;
	for (let index = 0; index < 300; index++) node = node.n;
	return node.leaf;
}

/**
 * Make the closure this module reads `deep.d300` with, for the host to plant on a global: a function of this file's
 * own, whose read is this module's wherever it is run from, a reader's call among them (#2051).
 * @returns {function(): number} The closure.
 */
export function makeClosure() {
	return () => peek();
}

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
