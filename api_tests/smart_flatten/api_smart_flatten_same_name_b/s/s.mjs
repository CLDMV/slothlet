/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/smart_flatten/api_smart_flatten_same_name_b/s/s.mjs
 *	@Date: 2026-10-08T00:00:00-07:00 (1791442800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:10-08:00 (1798825330)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#583): default same-named file plus a same-named folder
 * @module api_smart_flatten_same_name_b.s.s
 */

/**
 * @returns {string} Marker naming this leaf.
 */
export default function s() {
	return "s";
}

/**
 * @returns {string} Marker naming this leaf.
 */
export function extra() {
	return "s.extra";
}
