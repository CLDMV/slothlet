/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_object_loop/api/box/box.mjs
 *	@Date: 2026-11-28T17:36:17-08:00 (1795916177)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T17:38:44-08:00 (1795916324)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A folder's self-named file whose default object refers to itself.
 * @module api_test_object_loop/box/box
 */
const box = { b: 1 };
box.loop = box;
export default box;
