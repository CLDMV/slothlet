/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_plain_copy_wait_browser/gate/hold.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:45-08:00 (1798825125)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf whose call waits at a gate the host holds, then reports who the vault sees. A sibling api file
 * of the instance imports this file itself, so two modules of it run: the one slothlet built this leaf from, and the
 * sibling's plain import of it.
 *
 * @module api_tests/api_test_plain_copy_wait_browser/gate/hold
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Wait at the gate, then report who the vault sees.
 * @param {Promise<void>} gate - The gate the host holds.
 * @returns {Promise<string|null>} The caller the vault saw.
 * @public
 * @example
 * api.gate.hold.gated(gate); // waits, then the caller's api path
 */
export async function gated(gate) {
	await gate;
	return self.vault.secret.whoami();
}
