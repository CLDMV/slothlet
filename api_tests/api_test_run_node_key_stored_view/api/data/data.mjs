/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_node_key_stored_view/api/data/data.mjs
 *	@Date: 2026-12-21T20:56:47-08:00 (1797915407)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T20:56:47-08:00 (1797915407)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting a nested plain object and a function reporting what its own values hold.
 */
import { makeValues, stateOf } from "../../lib/values.mjs";

const values = makeValues();

export const box = values.box;

/**
 * What the module's own values hold now.
 * @returns {object} Their state.
 */
export function raw() {
	return stateOf(values);
}
