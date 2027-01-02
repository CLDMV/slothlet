/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_collision_events/pkg_b/shared/alpha.mjs
 *	@Date: 2026-09-21T08:00:12-07:00 (1790002812)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:35:20-08:00 (1798824920)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Value leaf → `shared.alpha`. Collides with package A's; dropped under merge.
 * @module api_test_collision_events.pkg_b.shared.alpha
 */
/** @returns {string} Identifier. */
export function alpha() {
	return "B:alpha";
}
