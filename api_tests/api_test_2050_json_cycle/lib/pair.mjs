/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/lib/pair.mjs
 *	@Date: 2026-12-22T04:35:00-08:00 (1797942900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:02-08:00 (1798824842)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The pair the two cross files export halves of: `one` holds `two` and `two` holds `one` back, so
 * the cycle crosses two files while no leaf file imports another (a leaf imports lib files only, and lib folders
 * live outside the api tree).
 * @module api_test_2050_json_cycle.lib.pair
 */
export const one = { name: "one" };
export const two = { name: "two" };
one.two = two;
two.one = one;
