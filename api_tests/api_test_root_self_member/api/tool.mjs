/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_self_member/api/tool.mjs
 *	@Date: 2026-11-30T07:35:21-08:00 (1796052921)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:31-08:00 (1798825171)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A root function that holds itself as a member.
 * @module api_test_root_self_member.tool
 */

/**
 * Answer 1.
 * @returns {number} 1.
 */
function tool() {
	return 1;
}
tool.me = tool;

export default tool;
