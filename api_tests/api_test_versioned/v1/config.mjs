/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_versioned/v1/config.mjs
 *	@Date: 2026-04-01T22:37:31-07:00 (1775108251)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:26-08:00 (1798825286)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * v1 config fixture — returns objects tagged with version: "v1"
 */

/**
 * Get a configuration setting — v1 implementation.
 * @param {string} key - The setting key.
 * @returns {{ value: string|null, version: string, key: string }}
 * @example
 * getSetting("timeout"); // { value: null, version: "v1", key: "timeout" }
 */
export const getSetting = (key) => ({ value: null, version: "v1", key });
