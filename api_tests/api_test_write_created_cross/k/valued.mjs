/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/k/valued.mjs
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
 * @fileoverview A module another test module adds over a created object, exporting members of the object's names.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * A member the created object does not hold.
 * @type {string}
 */
export const f = "K-f";

/**
 * A member the created object holds too.
 * @type {string}
 */
export const v = "K-v";

/**
 * Write over this module's own `v`.
 * @param {*} value - The value.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * putKv(5); // "done"
 */
export function putKv(value) {
	try {
		self.p.store.made.v = value;
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
