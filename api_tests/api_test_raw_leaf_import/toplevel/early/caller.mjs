/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/toplevel/early/caller.mjs
 *	@Date: 2026-10-17T23:09:33-07:00 (1792303773)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:51-07:00 (1792304211)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf calling another leaf's function while it loads (#626): refused, as `self` cannot reach a
 * leaf the api has not built yet either.
 * @module api_test_raw_leaf_import.toplevel.early.caller
 */
import { build } from "./target.mjs";

/**
 * Computed while the module loads.
 * @type {*}
 */
export const built = build();

/**
 * Read what loading computed.
 * @returns {*} The value.
 */
export function read() {
	return built;
}
