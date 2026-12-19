/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1464_lazy_nest_close/closer/closer.mjs
 *	@Date: 2026-12-18T18:18:52-08:00 (1797646732)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:19:02-08:00 (1797650342)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * What closing `self.nest.deep` answers a module.
 * @param {"freeze"|"seal"|"preventExtensions"} kind - The closing.
 * @returns {string} `ok`, or the code of what it threw.
 */
export function close(kind) {
	try {
		Object[kind](self.nest.deep);
		return "ok";
	} catch (error) {
		return error.code ?? error.constructor?.name;
	}
}
