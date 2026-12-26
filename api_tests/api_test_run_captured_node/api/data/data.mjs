/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_captured_node/api/data/data.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T20:11:06-08:00 (1796962266)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting a plain object and a function reporting what its own values hold.
 */
import { makeValues, stateOf } from "../../lib/values.mjs";

const values = makeValues();

export const obj2 = values.obj2;

/**
 * What the module's own values hold now.
 * @returns {object} Their state.
 */
export function raw() {
	return stateOf(values);
}
