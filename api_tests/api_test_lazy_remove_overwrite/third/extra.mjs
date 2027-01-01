/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_remove_overwrite/third/extra.mjs
 *	@Date: 2026-09-28T23:35:31-07:00 (1790663731)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:53-08:00 (1798825013)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Third module's leaf, merged into the overwritten namespace after the overwrite (#531).
 * @module api_test_lazy_remove_overwrite
 */

/**
 * Return a marker identifying which module's implementation ran.
 * @returns {string} Marker string.
 */
export function hello() {
	return "third-hello";
}
