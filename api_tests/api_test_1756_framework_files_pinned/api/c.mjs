/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/c.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:11:34-08:00 (1797844294)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows read (#1756): its answer is the marker the permission rules allow a and b to
 * read, so a call that reaches it under rules a->b, a->c and b->c answers "c".
 *
 * @module api_test_1756_framework_files_pinned.api.c
 */

/**
 * The marker module c answers.
 * @returns {Promise<string>} The marker.
 * @public
 * @example
 * api.c.read(); // "c"
 */
export async function read() {
	return "c";
}
