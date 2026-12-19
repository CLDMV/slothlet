/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_front_values/api/data.mjs
 *	@Date: 2026-12-01T15:03:49-08:00 (1796166229)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:54:01-08:00 (1796212441)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values a run's host reads as fronts once the run has a tree of its own.
 * @module api_tests/api_test_run_host_front_values/api/data
 */

import { makeValues } from "../lib/values.mjs";

const values = makeValues();

export const map = values.map;
export const set = values.set;
export const outer = values.outer;
export const holder = values.holder;
export const list = values.list;
export const bytes = values.bytes;

/**
 * The keys of the file's own `Map`, as the file holds it.
 * @returns {Array<*>} The keys.
 */
export function mapKeys() {
	return [...map.keys()];
}
