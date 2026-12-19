/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_inspect_hook/v/site.mjs
 *	@Date: 2026-12-13T12:24:18-08:00 (1797193458)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:40:45-08:00 (1797259245)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";

class Hidden {
	#secret = "s";
	label = "shown";
	[util.inspect.custom]() {
		return `hidden ${this.#secret}`;
	}
}

export const url = new URL("https://example.com/x");
export const headers = new Headers({ a: "b" });
export const hidden = new Hidden();
