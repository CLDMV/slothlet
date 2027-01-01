/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_routes/addon/guest.mjs
 *	@Date: 2026-12-12T05:40:05-08:00 (1797082805)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:58-08:00 (1798825258)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module mounted with `api.add` that owns only its own folder.
 * @module api_test_structure_close_routes.addon.guest
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Close the whole api, or fix a member of it, from this module.
 * @param {string} op - `freeze` or `define`.
 * @returns {boolean} True when it went through.
 */
export function change(op) {
	if (op === "freeze") Object.freeze(self);
	else Object.defineProperty(self, "fresh", { value: 1 });
	return true;
}
