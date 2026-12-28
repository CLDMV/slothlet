/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_second_key/api/keeper.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that stores one object under two keys through `self`.
 * @module api_tests/api_test_run_second_key/api/keeper
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Store an object at a key, then what that key answers at a second one.
 * @param {string} first - The first key.
 * @param {string} second - The second key.
 * @param {object} object - The object.
 */
export function store(first, second, object) {
	self[first] = object;
	self[second] = self[first];
}
