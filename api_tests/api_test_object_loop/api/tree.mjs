/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_object_loop/api/tree.mjs
 *	@Date: 2026-11-28T17:36:17-08:00 (1795916177)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T17:38:45-08:00 (1795916325)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object whose nested member refers back up to it (`t.child.up = t`).
 * @module api_test_object_loop/tree
 */
const tree = { a: 1, child: { n: 2 } };
tree.child.up = tree;
export default tree;
