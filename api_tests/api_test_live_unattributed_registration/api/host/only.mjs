/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_unattributed_registration/api/host/only.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf no rule lets the module reach — the elevation probe for a hook whose
 * registering identity could not be attributed: a host-registered hook's handler runs with the
 * caller's standing, so reaching this leaf from the hook is reaching it as the host.
 * @module api_test_live_unattributed_registration.host.only
 */

/**
 * Answer a value only the host may read.
 * @returns {string} `"host-data"`.
 */
export function data() {
	return "host-data";
}
