/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_plain_copy_wait_browser/sibling/sib.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T23:03:56-08:00 (1796799836)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A sibling api file that imports the gate leaf's file itself. What that import evaluates is this file's
 * code, held to this file's rules, while the gate leaf's own module stays the leaf's.
 *
 * @module api_tests/api_test_plain_copy_wait_browser/sibling/sib
 */

import * as hold from "../gate/hold.mjs";

/**
 * Run the gate file's `gated` as this file loaded it, with the gate the host hands in.
 * @param {Promise<void>} gate - The gate the host holds.
 * @returns {Promise<string|null>} The caller the vault saw.
 * @public
 * @example
 * api.sibling.sib.runCopy(gate); // waits, then the caller the vault saw
 */
export function runCopy(gate) {
	return hold.gated(gate);
}

/**
 * Hand out the gate file's `gated` as this file loaded it, for the host to run.
 * @returns {Function} The function.
 * @public
 * @example
 * api.sibling.sib.give()(gate); // waits, then the caller the vault saw
 */
export function give() {
	return hold.gated;
}
