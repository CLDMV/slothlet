/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/who/who.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:57:42-08:00 (1797814662)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module no rule names, which calls what it is handed, at the top level or inside an object.
 * @module api_tests/api_test_unread_getter/who/who
 */

/**
 * Call what the caller handed over.
 * @param {Function} fn - The function.
 * @returns {Promise<string>} What it answered.
 */
export const run = async (fn) => await fn();

/**
 * Call what the caller handed over inside an object.
 * @param {{cb: Function}} box - The object holding the function.
 * @returns {Promise<string>} What it answered.
 */
export const runNested = async (box) => await box.cb();
