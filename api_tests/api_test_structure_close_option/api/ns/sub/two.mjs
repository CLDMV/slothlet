/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/api/ns/sub/two.mjs
 *	@Date: 2026-12-11T21:02:41-08:00 (1797051761)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:56-08:00 (1798825256)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A leaf of the nested folder.
 * @returns {string} Its name.
 */
export function third() {
	return "third";
}

/** A second export, so the file is a namespace. */
export const fourth = 4;
