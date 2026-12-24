/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_deleted_setter/api/fx/fx.mjs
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
 * @fileoverview A module whose default export is a function holding accessors as members, and the functions a run calls
 * into the file with (#1823).
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeFx } from "../../lib/values.mjs";

const { fx, state, takeDown } = makeFx();

/**
 * The call into the file that deletes and replaces the function's accessors.
 * @returns {void}
 */
fx.setup = () => {
	takeDown();
};

/**
 * What the function's state holds now.
 * @returns {object} The state.
 */
fx.raw = () => ({ ...state });

/**
 * A module write through its own `self` to the function's get-and-set accessor.
 * @returns {void}
 */
fx.writeTrapByModule = () => {
	self.fx.trap = 5;
};

/**
 * A module write through its own `self` to the function's accessor the teardown replaces.
 * @returns {void}
 */
fx.writeTrapReplacedByModule = () => {
	self.fx.trapReplaced = 5;
};

export default fx;
