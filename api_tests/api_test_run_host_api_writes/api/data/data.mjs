/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_api_writes/api/data/data.mjs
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
 * @fileoverview A module exporting plain objects, arrays, a class instance, an emitter and a function (the values
 * `api_test_run_write_copies` makes), and a function reporting what its own values hold.
 */
import { makeValues, stateOf } from "../../../api_test_run_write_copies/lib/values.mjs";

const values = makeValues();

export const cfg = values.cfg;
export const obj = values.obj;
export const inst = values.inst;
export const bus = values.bus;
export const fn = values.fn;

/**
 * What the module's own values hold now.
 * @returns {object} Their state.
 */
export function raw() {
	return stateOf(values);
}
