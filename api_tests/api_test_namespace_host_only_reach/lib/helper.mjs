/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_host_only_reach/lib/helper.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A helper file of the module in the host-only reach suite (#2034): reads a path off an object.
 * @module api_tests/api_test_namespace_host_only_reach/lib/helper
 */

/**
 * Read `path` off `object`.
 * @param {object} object - What to read from.
 * @param {string} path - Dotted names.
 * @returns {*} The value.
 */
export function viaHelper(object, path) {
	return path.split(".").reduce((value, key) => value?.[key], object);
}
