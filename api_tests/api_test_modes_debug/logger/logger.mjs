/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_modes_debug/logger/logger.mjs
 *	@Date: 2026-02-27T22:37:47-08:00 (1772260667)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:09-08:00 (1798825089)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Logger module for modes-processor debug coverage testing.
 * @module api_test_modes_debug.logger.logger
 * @memberof module:api_test_modes_debug
 */
/**
 * @namespace logger
 * @memberof module:api_test_modes_debug.logger
 * @alias module:api_test_modes_debug.logger.logger
 */

/**
 * Logger API module for modes-processor debug coverage testing.
 * Uses folder/folder.mjs pattern with a default export function (Case 2).
 * @default
 */
export default function logger(msg) {
	return `[LOG] ${msg}`;
}

/** @type {string} */
export const level = "info";
