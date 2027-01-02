/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_force_shadow/create.mjs
 *	@Date: 2026-09-29T02:01:58-07:00 (1790672518)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:09-08:00 (1798825149)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that overwrites the first module's at the same path (#530).
 * @module api_test_reload_force_shadow.create
 */

/**
 * @function create
 * @returns {string} `"shadow:create"`.
 */
export function create() {
	return "shadow:create";
}
