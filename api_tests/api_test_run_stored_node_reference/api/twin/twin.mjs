/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node_reference/api/twin/twin.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node that is a class instance, and a read of the instance's real state.
 * @module api_tests/api_test_run_stored_node_reference/api/twin
 */
import { makeValues, stateOf } from "../../lib/values.mjs";

const values = makeValues();

/**
 * A class instance held as a node.
 * @type {object}
 */
export const a = values.a;

/**
 * The instance's real state of the node.
 * @returns {string} The state.
 */
export function raw() {
	return stateOf(values).a;
}
