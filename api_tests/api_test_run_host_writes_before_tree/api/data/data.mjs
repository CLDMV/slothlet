/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_writes_before_tree/api/data/data.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:06:22-08:00 (1796108782)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting a plain object, an array, a `Map`, a `Set`, a `Date` and a typed array (see `lib/values.mjs`).
 */
import { makeValues } from "../../lib/values.mjs";

const values = makeValues();

export const cfg = values.cfg;
export const list = values.list;
export const map = values.map;
export const set = values.set;
export const date = values.date;
export const bytes = values.bytes;

/**
 * Load the module.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}
