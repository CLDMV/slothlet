/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_borrow_cold/deep/sub/file.mjs
 *	@Date: 2026-12-20T08:28:32-08:00 (1797784112)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:24-08:00 (1797784764)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file two folders down, so lazy mode reaches its members through stand-ins before it loads.
 * @module api_tests/api_test_run_borrow_cold/deep/sub/file
 */

export const list = [{ a: 1 }, { a: 2 }];

/**
 * Answer the first element's member.
 * @returns {number} Its value.
 */
export function get() {
	return list[0].a;
}
