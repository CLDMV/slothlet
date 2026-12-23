/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close/api/named.mjs
 *	@Date: 2026-12-12T09:02:28-08:00 (1797094948)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file with a default function and a named export: a file with several exports.
 * @module api_test_structure_close.named
 */

/**
 * The default function.
 * @returns {string} Its answer.
 */
export default function named() {
	return "named";
}

/** The named export. */
export const extra = 2;
