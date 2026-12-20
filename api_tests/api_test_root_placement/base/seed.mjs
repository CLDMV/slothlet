/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_placement/base/seed.mjs
 *	@Date: 2026-12-19T10:55:58-08:00 (1797706558)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:54:17-08:00 (1797746057)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A data member base loads at the root, for the root-placement suites (#1717): `api.seed`, the reference a
 * member the host writes is compared with. While a suite sets the gate on `globalThis[Symbol.for(
 * "slothlet.test.rootPlacementGate")]` (`{ enter, opened }`), loading the file calls `enter` and waits for `opened`, so a
 * reload of the folder is under way until the suite opens the gate.
 * @module api_test_root_placement/base/seed
 */

// A suite holding a reload in flight sets this gate: the file's load (a reload's build included) tells it it has
// started, then waits until the suite opens it.
const gate = globalThis[Symbol.for("slothlet.test.rootPlacementGate")];
if (gate !== undefined) {
	gate.enter();
	await gate.opened;
}

/** A base-loaded data object. @type {{v: number}} */
export default { v: 1 };
