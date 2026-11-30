/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_typegen_merged_member/tool/tool.mjs
 *	@Date: 2026-11-29T23:38:48-08:00 (1796024328)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-29T23:52:11-08:00 (1796025131)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The folder's own file: its default function is the callable the folder's members are merged onto.
 */

/**
 * Run the tool.
 * @param {string} input - What to run it on.
 * @returns {string} The result.
 * @example
 * tool("x"); // "tool:x"
 */
export default function tool(input) {
	return `tool:${input}`;
}
