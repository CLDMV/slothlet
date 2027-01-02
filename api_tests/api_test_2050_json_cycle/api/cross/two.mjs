/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2050_json_cycle/api/cross/two.mjs
 *	@Date: 2026-12-22T04:35:00-08:00 (1797942900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:01-08:00 (1798824841)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The other half of the cycle that crosses two files: the export `one` holds, which holds `one`
 * back (see lib/pair.mjs, where the pair is built, and one.mjs).
 * @module api_test_2050_json_cycle.api.cross.two
 */
import { two as pairTwo } from "../../lib/pair.mjs";

export const two = pairTwo;
