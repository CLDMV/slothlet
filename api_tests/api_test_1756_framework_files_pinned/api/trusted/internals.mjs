/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/trusted/internals.mjs
 *	@Date: 2026-12-21T21:19:26-08:00 (1797916766)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:58:44-08:00 (1797919124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview This module's own private member: the answer only the module's own code reads through `self`, so a
 * compile of the host's running under it tells whose code the walk took it for (#1756).
 *
 * @module api_test_1756_framework_files_pinned.api.trusted.internals
 */

/**
 * The module's private marker.
 * @returns {string} The marker.
 * @private
 *
 * @example
 * self.trusted.internals.__secret(); // "s3cret"
 */
export function __secret() {
	return "s3cret";
}
