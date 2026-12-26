/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_writes/api/data.mjs
 *	@Date: 2026-12-01T07:57:21-08:00 (1796140641)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:22:04-08:00 (1796142124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Built-in data values (a `Map`, a `Set`, a `Date`, a `Uint8Array`, a `RegExp`, a `DataView`), and a
 * function reporting what they hold, read by this file on its own values.
 * @module api_test_run_host_builtin_writes.data
 */
import { makeData, stateOfData } from "../lib/rows.mjs";

const values = makeData();

export const map = values.map;
export const set = values.set;
export const date = values.date;
export const bytes = values.bytes;
export const pattern = values.pattern;
export const view = values.view;

/**
 * What the file's own values hold now.
 * @returns {object} Their state.
 */
export function state() {
	return stateOfData(values);
}
