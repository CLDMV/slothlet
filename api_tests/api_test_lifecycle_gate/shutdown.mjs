/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifecycle_gate/shutdown.mjs
 *	@Date: 2026-09-28T22:30:00-07:00 (1790659800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:14-08:00 (1798825034)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #529: the user's own root `shutdown` (a contribution to the default
 * `shutdown` routine), run by the root `api.shutdown()` teardown.
 * @module api_test_lifecycle_gate.shutdown
 */

/**
 * Record that the user's shutdown ran.
 * @returns {void}
 */
export default function shutdown() {
	(globalThis.__slothletLifecycleGateLog ??= []).push("user:shutdown");
}
