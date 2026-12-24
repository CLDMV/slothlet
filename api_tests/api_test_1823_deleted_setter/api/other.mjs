/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_deleted_setter/api/other.mjs
 *	@Date: 2026-12-23T03:51:57-08:00 (1798026717)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T03:51:57-08:00 (1798026717)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A second module that writes to the function the first holds, through its own `self` (#1823).
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * A write to the exported function's get-and-set accessor.
 * @returns {void}
 */
export function writeFxTrap() {
	self.fx.trap = 5;
}

/**
 * A write to the exported function's accessor the teardown replaces.
 * @returns {void}
 */
export function writeFxTrapReplaced() {
	self.fx.trapReplaced = 5;
}
