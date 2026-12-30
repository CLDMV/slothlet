/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1578_lib_folder_leaf/api/first.mjs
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
 * @fileoverview A leaf file that imports the tree's own lib file — a same-module lib import, allowed (#1578).
 * @module api_test_1578_lib_folder_leaf.api.first
 */
import { helper } from "../lib/helper.mjs";

/**
 * The lib file's answer.
 * @returns {string} What the lib file holds.
 * @example
 * act(); // "helper"
 */
export const act = () => helper;
