/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/arr.mjs
 *	@Date: 2026-12-28T06:36:24+00:00 (1798439784)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:11-08:00 (1798824791)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `arr` module of the member-descriptor fixture: its default export is an array, so a definition made through
 * the node can be told from what the array itself holds. The raw array is held under a global symbol, so a probe
 * can read what the array holds without a second instance of the module.
 */

/** The array the module exports, held so its raw shape can be probed. */
const body = [1, 2];

globalThis[Symbol.for("t2482.arr")] = body;

export default body;
