/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2070_named_fn_print/other/probe.mjs
 *	@Date: 2026-12-22T11:58:07-08:00 (1797969487)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T12:01:53-08:00 (1797969713)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

export function probe() {
	const out = { node: null, member: null, call: null };
	try {
		out.node = util.inspect(self.ns);
	} catch (e) {
		out.node = `THREW ${e.code ?? e.name}`;
	}
	try {
		out.member = util.inspect(self.ns.fn);
	} catch (e) {
		out.member = `THREW ${e.code ?? e.name}`;
	}
	try {
		out.call = self.ns.fn();
	} catch (e) {
		out.call = `THREW ${e.code ?? e.name}`;
	}
	return out;
}
