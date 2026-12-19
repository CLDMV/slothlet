/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected/api/calls/calls.mjs
 *	@Date: 2026-11-29T14:39:56-08:00 (1795991996)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T15:41:42-08:00 (1795995702)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One leaf, so the probe has an instance to load and shut down.
 * @module api_test_shutdown_collected.calls
 */

/**
 * Answers 1.
 * @returns {number} 1.
 */
export function ping() {
	return 1;
}
