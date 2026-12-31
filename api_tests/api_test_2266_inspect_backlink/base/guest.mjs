/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2266_inspect_backlink/base/guest.mjs
 *	@Date: 2026-12-30T17:37:31-08:00 (1798681051)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T18:13:43-08:00 (1798683223)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/**
 * Walks the back-link route from the planted value.
 * @param {Array<string|number>} route - The member steps from `self.v.r` to the back-link's copy.
 * @returns {*} The value the route reaches.
 */
const at = (route) => {
	let value = self.v.r;
	for (const step of route) value = value[step];
	return value;
};

/**
 * Runs one read and reports the value or the refusal code.
 * @param {Function} read - The read.
 * @returns {string} The value, or the code the read was refused with.
 */
const attempt = (read) => {
	try {
		return String(read());
	} catch (error) {
		return `throw: ${String(error.code ?? error.message)}`;
	}
};

/**
 * What the planted value and its back-link's copy show a module's `util.inspect`, and what the direct read and
 * the back-link route's read of the denied member answer.
 * @param {Array<string|number>} route - The member steps from `self.v.r` to the back-link's copy.
 * @returns {Promise<{direct: string, routeRead: string, print: string, routePrint: string}>} The rows.
 */
export const rows = async (route) => ({
	direct: attempt(() => String(self.v.r.secret.s)),
	routeRead: attempt(() => String(at(route).secret.s)),
	print: util.inspect(self.v.r, { depth: 3 }).replace(/\n/g, " | "),
	routePrint: util.inspect(at(route), { depth: 3 }).replace(/\n/g, " | ")
});
