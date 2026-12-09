/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_helper_importers/lib/helper.mjs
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
 * A helper that reads a member of an api it is given.
 * @module api_test_helper_importers.lib.helper
 */

/**
 * Call the `get` function of the api's `vault` folder.
 * @param {object} api - The api.
 * @returns {*} What it returns.
 */
export const helperFn = (api) => api.vault.get();
