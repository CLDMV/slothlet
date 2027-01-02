/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_default_named/api/dmap.mjs
 *	@Date: 2026-11-30T07:05:10-08:00 (1796051110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:35:28-08:00 (1798824928)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A Map default export with a named function beside it.
 * @module api_test_data_default_named.dmap
 */
const held = new Map();

export default held;

/**
 * Put an entry in the map.
 * @param {string} key - The key.
 * @param {*} value - The value.
 * @returns {number} The map's size after.
 */
export function fill(key, value) {
	held.set(key, value);
	return held.size;
}
