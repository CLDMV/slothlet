/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_api_root_integrity/asyncroot/root.mjs
 *	@Date: 2026-11-15T00:00:00-08:00 (1794729600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:42-08:00 (1798824882)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The root's only file with a default-export async function, and a number beside it.
 * @module api_test_api_root_integrity/asyncroot/root
 */

/** A number. */
export const rnum = 1;

/**
 * The root's own function.
 * @returns {Promise<string>} A marker.
 */
export default async function root() {
	return "root";
}
