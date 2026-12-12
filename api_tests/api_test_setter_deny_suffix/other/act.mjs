/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_deny_suffix/other/act.mjs
 *	@Date: 2026-12-12T02:10:00-08:00 (1797070200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T02:10:00-08:00 (1797070200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes members of `data.obj` as this module, answering "ok" or the code of what was thrown.
 * @module api_test_setter_deny_suffix/other/act
 */

import { self } from "@cldmv/slothlet/runtime";

const attempt = (action) => {
	try {
		action();
		return "ok";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
};

/**
 * Assign to a member of `data.obj`.
 * @param {string} member - `x` or `sx`.
 * @returns {string} "ok" or the error code.
 */
export const write = (member) => attempt(() => (self.data.obj[member] = 5));
