/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node_reference/api/pair/pair.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T12:30:49-08:00 (1798403449)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that stores the value it is handed under a second key of the run's `self`, as its own code
 * would: the store a run inside a run makes in a module's code, not in the run's own callback.
 * @module api_test_run_stored_node_reference.api.pair
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Store `value` under a second key of the running run's `self` and read it back there.
 * @param {*} value - The value to store.
 * @returns {Array<*>} What the second key reads: the first member and the JSON of what it holds.
 */
export function store(value) {
	self.u = value;
	return [self.u.n, JSON.stringify(self.u)];
}
