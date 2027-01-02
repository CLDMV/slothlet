/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/k/nested.mjs
 *	@Date: 2026-12-27T22:40:25-08:00 (1798440025)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:42-08:00 (1798825302)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module another test module adds over a created object, exporting an object of the object's name.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * A data object the created object holds one of too.
 * @type {{k: number}}
 */
export const o = { k: 1 };

/**
 * Add a key to this module's own object.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * addW(); // "done"
 */
export function addW() {
	try {
		self.p.store.made.o.w = 2;
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
