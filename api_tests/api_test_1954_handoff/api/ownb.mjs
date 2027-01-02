/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/ownb.mjs
 *	@Date: 2027-01-02T03:34:53-08:00 (1798889693)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T03:39:29-08:00 (1798889969)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import vm from "node:vm";

/**
 * Bind the built-in in the module's own code and leave it on the global object.
 * @returns {string} What the bind gave.
 */
export const make = () => {
	globalThis.__I2762_OWN ??= vm.runInThisContext.bind(vm, "1+1");
	return "made";
};
