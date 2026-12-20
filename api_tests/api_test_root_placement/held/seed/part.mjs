/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_placement/held/seed/part.mjs
 *	@Date: 2026-12-20T08:20:00-08:00 (1797783600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:46:36-08:00 (1797785196)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A member of the folder `seed`, for the root-placement suites (#1717). A lazy add of `held` loads this file
 * when it merges its `seed` into the node already there. While a suite sets the gate on `globalThis[Symbol.for(
 * "slothlet.test.rootPlacementGate")]` (`{ enter, opened }`), loading the file calls `enter` and waits for `opened`, so
 * that merge is under way until the suite opens the gate.
 * @module api_test_root_placement/held/seed/part
 */

const gate = globalThis[Symbol.for("slothlet.test.rootPlacementGate")];
if (gate !== undefined) {
	gate.enter();
	await gate.opened;
}

/**
 * Answer the file's name.
 * @returns {string} `"part"`.
 */
export function part() {
	return "part";
}
