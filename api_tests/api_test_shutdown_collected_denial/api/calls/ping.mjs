/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_denial/api/calls/ping.mjs
 *	@Date: 2026-12-02T23:32:31-08:00 (1796283151)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T23:51:21-08:00 (1796284281)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One leaf, so the probe has an instance to load and shut down.
 * @module api_test_shutdown_collected_denial.calls
 */

/**
 * Answers 1.
 * @returns {number} 1.
 */
export function ping() {
	return 1;
}
