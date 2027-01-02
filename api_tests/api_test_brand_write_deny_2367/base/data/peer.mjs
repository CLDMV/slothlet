/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_write_deny_2367/base/data/peer.mjs
 *	@Date: 2026-12-28T09:15:33-08:00 (1798478133)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:53-08:00 (1798824893)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shared } from "./__shared.mjs";
import util from "node:util";

export function change() {
	shared.set("p", 2);
	return "ok";
}

export function writeMap(m) {
	const proxy = util.types.isProxy(m);
	try {
		m.set("peer", 1);
		return `${proxy}/accepted`;
	} catch (error) {
		return `${proxy}/${error?.code ?? error?.name ?? String(error)}`;
	}
}
