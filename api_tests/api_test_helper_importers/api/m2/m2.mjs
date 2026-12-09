/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_helper_importers/api/m2/m2.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:24:54-08:00 (1796833494)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
/**
 * A module that imports the shared helper and hands its function out.
 * @module api_test_helper_importers.m2
 */

import { helperFn } from "../../lib/helper.mjs";

/**
 * Hand out the helper's function.
 * @returns {Function} The function.
 */
export const give = () => helperFn;
