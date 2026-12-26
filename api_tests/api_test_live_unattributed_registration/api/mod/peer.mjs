/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_unattributed_registration/api/mod/peer.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module's second api path (`mod.peer`), importing the sibling file `activate`
 * resumes in, so that file is both paths' code and the stack cannot tell which of them is running
 * in it.
 * @module api_test_live_unattributed_registration.mod.peer
 */
import { afterGate } from "../../lib/mod/resume.mjs";

/**
 * Stay suspended on the gate — a second api path of this module in flight, sharing `resume.mjs`.
 * @param {Promise<void>} gate - Released by the test.
 * @returns {Promise<string>} `"waited"`.
 */
export async function wait(gate) {
	await gate;
	return typeof afterGate === "function" ? "waited" : "missing";
}
