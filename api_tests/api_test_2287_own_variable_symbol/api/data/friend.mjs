/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_symbol/api/data/friend.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:15-08:00 (1798824855)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no deny rule names: the allowed caller the refused-symbol case must still serve (#2287).
 * @module api_tests/api_test_2287_own_variable_symbol/api/data/friend
 */

import { self } from "@cldmv/slothlet/runtime";

const S = Symbol.for("slothlet.test.2287.symbol");

/**
 * Call the data module's symbol-keyed function.
 * @returns {string} The function's answer.
 */
export function call() {
	return self.data.o[S]();
}
