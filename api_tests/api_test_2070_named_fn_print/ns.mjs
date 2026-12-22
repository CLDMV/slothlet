/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2070_named_fn_print/ns.mjs
 *	@Date: 2026-12-22T05:11:07-08:00 (1797945067)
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

let calls = 0;

class C {
	constructor() {
		this.fn = () => {
			calls++;
			return 1;
		};
		this.fn.extra = "E";
	}
}

const instance = new C();

export default instance;

export function show() {
	return { mod: util.inspect(self.ns), fn: util.inspect(self.ns.fn) };
}

export function showRun() {
	return { mod: util.inspect(self.ns), fn: util.inspect(self.ns.fn) };
}

export function count() {
	return calls;
}
