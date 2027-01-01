/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_wrapper_prop_members/label.mjs
 *	@Date: 2026-10-07T00:00:00-07:00 (1791356400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:37-08:00 (1798825297)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#571): a module whose `name` export is a primitive, so nothing can nest under it.
 * @module api_test_wrapper_prop_members.label
 */

/** @type {string} */
export const name = "label-name";

/**
 * @returns {string} Marker naming this leaf.
 */
export function get() {
	return "label.get";
}
