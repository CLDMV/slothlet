/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_default_named/api/pobj.mjs
 *	@Date: 2026-11-30T07:05:10-08:00 (1796051110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T07:13:07-08:00 (1796051587)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain-object default export with a named function beside it.
 * @module api_test_data_default_named.pobj
 */
const held = { size: 0 };

export default held;

/**
 * Count one more.
 * @returns {number} The count after.
 */
export function fill() {
	held.size++;
	return held.size;
}
