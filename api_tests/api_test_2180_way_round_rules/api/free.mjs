/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_way_round_rules/api/free.mjs
 *	@Date: 2026-12-27T13:53:17-08:00 (1798408397)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:53:17-08:00 (1798408397)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * What a module no rule refuses anything reads of a result it is handed.
 * @param {object} result - The result.
 * @returns {string} The members read.
 */
export const look = (result) => `${result.k1.parent.secret} ${result.k1.parent.pub}`;
