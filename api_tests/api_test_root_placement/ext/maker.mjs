/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_placement/ext/maker.mjs
 *	@Date: 2026-12-19T13:38:32-08:00 (1797716312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:56:58-08:00 (1797717418)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An added module that makes a root member from its own code, for the root-placement suites (#1717):
 * `api.ext.maker.make()` puts `self.made` on the api root; `api.ext.maker.box` is a data object to alias.
 * @module api_test_root_placement/ext/maker
 */

import { self } from "@cldmv/slothlet/runtime";

/** A data object the module holds. @type {{v: number}} */
export const box = { v: 0 };

/**
 * Put `made` on the api root through `self`.
 * @returns {string} `"done"`, or the code of what the write threw.
 */
export function make() {
	try {
		self.made = { v: 1 };
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}
