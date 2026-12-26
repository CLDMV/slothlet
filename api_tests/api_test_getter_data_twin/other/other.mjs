/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin/other/other.mjs
 *	@Date: 2026-12-19T14:45:21-08:00 (1797720321)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:59:42-08:00 (1797728382)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module the rules allow everything: it reads through a value another module hands it.
 * @module api_tests/api_test_getter_data_twin/other/other
 */

/**
 * Read `s` of a value handed in, reporting what it gave or threw.
 * @param {object} value - The value.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
export const readS = (value) => {
	try {
		return { value: value.s };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Read `inner.t` of a value handed in, reporting what it gave or threw.
 * @param {object} value - The value.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
export const readInnerT = (value) => {
	try {
		return { value: value.inner.t };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};
