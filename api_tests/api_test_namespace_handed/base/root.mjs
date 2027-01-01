/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_handed/base/root.mjs
 *	@Date: 2026-11-08T00:56:22-08:00 (1794128182)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:17-08:00 (1798825097)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The base the handed-namespace tests mount their module onto.
 * @module api_test_namespace_handed/base
 */

/**
 * A member so the base has something to load.
 * @returns {string} Marker.
 * @example
 * ping(); // "root"
 */
export function ping() {
	return "root";
}
