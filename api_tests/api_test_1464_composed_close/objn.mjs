/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1464_composed_close/objn.mjs
 *	@Date: 2026-12-20T16:35:53-08:00 (1797813353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:07-08:00 (1798824787)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One file with an object default and named exports.
 * @module api_test_1464_composed_close.objn
 */

/** The object default. */
export default { n: 1 };

/** The named data export. */
export const extra = 2;

/** The named function export. */
export function ex() {
	return "ex";
}
