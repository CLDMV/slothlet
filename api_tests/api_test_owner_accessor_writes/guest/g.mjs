/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_owner_accessor_writes/guest/g.mjs
 *	@Date: 2026-12-13T12:42:00-08:00 (1797194520)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:35-08:00 (1798825115)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const attempt = (fn) => {
	try {
		fn();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/**
 * Another module's writes to the owner's accessor and data member, for the control row.
 * @returns {{shallowSx: string, shallowStore: string, deepSx: string, deepStore: string}} The answers.
 */
export function detail() {
	const out = {};
	out.shallowSx = attempt(() => (self.m.objs.shallow.sx = 7));
	out.shallowStore = attempt(() => (self.m.objs.shallow.store = 7));
	out.deepSx = attempt(() => (self.m.objs.deep.sx = 7));
	out.deepStore = attempt(() => (self.m.objs.deep.store = 7));
	return out;
}
