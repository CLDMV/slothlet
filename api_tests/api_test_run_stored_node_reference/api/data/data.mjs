/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node_reference/api/data/data.mjs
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
 * @fileoverview A node holding a nested object, and a read of the instance's real state.
 * @module api_tests/api_test_run_stored_node_reference/api/data
 */
import { makeValues, stateOf } from "../../lib/values.mjs";

const values = makeValues();

/**
 * A node with a nested object.
 * @type {{inner: {n: number}}}
 */
export const box = values.box;

/**
 * The instance's real state of the node.
 * @returns {string} The state.
 */
export function raw() {
	return stateOf(values).box;
}
