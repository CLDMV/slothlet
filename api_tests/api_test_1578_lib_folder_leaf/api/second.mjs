/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1578_lib_folder_leaf/api/second.mjs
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
 * @fileoverview A leaf file that imports a sibling leaf file of the api tree — refused, lib folder composed or not.
 * @module api_test_1578_lib_folder_leaf.api.second
 */
import { act } from "./first.mjs";

/**
 * The sibling's answer.
 * @returns {string} What the sibling's leaf returns.
 * @example
 * viaFirst(); // "helper"
 */
export const viaFirst = () => act();
