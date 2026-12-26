/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_deny_at_call/api/secret/sub/deep.mjs
 *	@Date: 2026-12-22T03:15:11-08:00 (1797938111)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T07:47:55-08:00 (1797954475)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf of a folder nested under the denied module.
 */
export default {
	/**
	 * A callable leaf of the nested folder.
	 * @returns {string} A fixed answer.
	 */
	peek() {
		return "deep";
	}
};
