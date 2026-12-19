/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand/writer/writer.mjs
 *	@Date: 2026-11-30T21:17:01-08:00 (1796102221)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:26-08:00 (1796103206)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The writer: runs brand calls on the owner's values through `self` and on values the owner hands over.
 * @module api_tests/api_test_builtin_brand/writer/writer
 */

import { self } from "@cldmv/slothlet/runtime";
import { callerFor } from "../lib/caller.mjs";
import { constructsFor } from "../lib/constructs.mjs";

const caller = callerFor(self);
const constructs = constructsFor(self);

/**
 * Run one brand row.
 * @param {object} row - The row.
 * @param {string} route - `"self"`, `"handed"` or `"frozen"`.
 * @param {string} [part] - `"member"` or `"brand"` to run only that half.
 * @returns {Promise<object>} The outcomes.
 */
export function brand(row, route, part) {
	return caller.brand(row, route, part);
}

/**
 * Run one construction row.
 * @param {object} spec - The row.
 * @returns {Promise<object>} The outcome.
 */
export function construct(spec) {
	return constructs.run(spec);
}
