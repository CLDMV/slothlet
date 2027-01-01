/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/extra/flaky.mjs
 *	@Date: 2026-12-12T13:21:28-08:00 (1797110488)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:57-08:00 (1798825257)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose load fails while a flag is set, to fail a reload.
 * @module api_test_structure_close_option.extra.flaky
 */

if (globalThis.__structureCloseFail) throw new Error("the load fails on purpose");

/**
 * @returns {string} Fine.
 */
export function fine() {
	return "fine";
}

export const kind = "flaky";
