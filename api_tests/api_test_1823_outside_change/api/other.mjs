/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_outside_change/api/other.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Changes the objects another file exports, through the set they belong to.
 */

/**
 * Change an object.
 * @param {string} kind - The object.
 * @param {string} how - The change.
 * @returns {void}
 */
export function change(kind, how) {
	globalThis.__S1823.change(kind, how);
}
