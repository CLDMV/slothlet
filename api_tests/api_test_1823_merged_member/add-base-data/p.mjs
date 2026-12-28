/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_member/add-base-data/p.mjs
 *	@Date: 2026-12-23T20:41:12-08:00 (1798087272)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T20:41:12-08:00 (1798087272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The node an accessor is added onto through `api.slothlet.api.add()`: its object holds a data `me` of its own, and
 * the functions that read and write `me` on that object as the module's own code does.
 */
const obj = { base: 1, me: 7 };

/**
 * What the module's own code reads at `me`.
 * @returns {number|undefined} The member.
 */
obj.read = () => obj.me;

/**
 * A write the module's own code makes to `me`.
 * @param {number} value - The value.
 * @returns {void}
 */
obj.put = (value) => {
	obj.me = value;
};

export default obj;
