/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_front/api/data.mjs
 *	@Date: 2026-12-01T11:21:39-08:00 (1796152899)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:25:30-08:00 (1796153130)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Built-in data values the run suite writes through the host's front, the run's view and `self`.
 * @module api_tests/api_test_run_host_builtin_front/api/data
 */

import { makeData, stateOfData } from "../../api_test_run_host_builtin_writes/lib/rows.mjs";

const values = makeData();

export const map = values.map;
export const set = values.set;
export const date = values.date;
export const bytes = values.bytes;
export const pattern = values.pattern;
export const view = values.view;

/**
 * What the file's own values hold.
 * @returns {object} Their state.
 */
export function state() {
	return stateOfData(values);
}
