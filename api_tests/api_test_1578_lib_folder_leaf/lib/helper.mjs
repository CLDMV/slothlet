/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1578_lib_folder_leaf/lib/helper.mjs
 *	@Date: 2026-12-30T12:58:54-08:00 (1798664334)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T12:58:54-08:00 (1798664334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lib file the folder-root composition holds inside the instance's tree, so a leaf file's import of it
 * is a same-module lib import (#1578).
 * @module api_test_1578_lib_folder_leaf.lib.helper
 */

/**
 * A fixed answer, for the importing file to return.
 * @type {string}
 */
export const helper = "helper";
