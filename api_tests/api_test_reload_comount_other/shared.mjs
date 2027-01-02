/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_comount_other/shared.mjs
 *	@Date: 2026-09-28T22:25:33-07:00 (1790659533)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:07-08:00 (1798825147)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf both co-mounted modules export under the same name (#525).
 * @module api_test_reload_comount_other.shared
 */

/**
 * @function shared
 * @returns {string} `"other:shared"`.
 */
export function shared() {
	return "other:shared";
}
