/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_handed_in/user/user.mjs
 *	@Date: 2026-12-20T02:27:11-08:00 (1797762431)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:20-08:00 (1797784760)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose code calls the function of the object `ns` keeps, through each of its holders.
 * @module api_tests/api_test_getter_handed_in/user/user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run an operation, answering its value or the code of what it threw.
 * @param {function(): *} operation - The operation.
 * @returns {{value: *}|{error: string}} What it answered.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Call the handed object's function through each holder, as a data member and through the getter.
 * @returns {object} What each call answered.
 */
export const callAll = () => ({
	object: attempt(() => self.ns.kobj.o.fn()),
	array: attempt(() => self.ns.karr[0].fn()),
	proxy: attempt(() => self.ns.kparr[0].fn()),
	getterObject: attempt(() => self.ns.gkobj.o.fn()),
	getterArray: attempt(() => self.ns.gkarr[0].fn()),
	getterProxy: attempt(() => self.ns.gkparr[0].fn())
});
