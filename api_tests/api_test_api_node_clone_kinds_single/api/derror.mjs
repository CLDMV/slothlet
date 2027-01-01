/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_api_node_clone_kinds_single/api/derror.mjs
 *	@Date: 2026-11-13T00:32:54-08:00 (1794558774)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:32-08:00 (1798824872)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An error, the file's default export.
 * @module api_test_api_node_clone_kinds/single/derror
 */

/** An error, the file's default export. */
export default new SyntaxError("bad", { cause: "why" });
