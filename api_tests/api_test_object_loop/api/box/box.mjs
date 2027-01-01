/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_object_loop/api/box/box.mjs
 *	@Date: 2026-11-28T17:36:17-08:00 (1795916177)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:27-08:00 (1798825107)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder's self-named file whose default object refers to itself.
 * @module api_test_object_loop/box/box
 */
const box = { b: 1 };
box.loop = box;
export default box;
